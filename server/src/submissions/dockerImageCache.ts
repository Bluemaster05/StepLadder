import type Docker from 'dockerode';
import { createHash, randomUUID } from 'crypto';
import { createWriteStream, promises as fs } from 'fs';
import * as path from 'path';
import { pipeline } from 'stream/promises';
import { getDockerImagesDir } from '../common/functions/storagePaths';
import { isAllowedImage } from '../grader-configs/graderDocker';
import { buildOnce, imageExists } from './graderImages';
import { GradingError } from './gradingError';

/** Where a run's Docker images are mounted, read-only, for its daemon to load. */
export const CONTAINER_DOCKER_IMAGES_DIR = '/opt/stepladder/docker-images';

const BYTES_PER_MB = 1024 * 1024;
// Unfinished downloads end in this, so pruning can tell them from saved tarballs
const PARTIAL_SUFFIX = '.partial';

/** A cached image tarball on the host, and where a run mounts it. */
export interface DockerImageTarball {
  image: string;
  hostPath: string;
  containerPath: string;
}

/** The file name an image's tarball is saved under. */
export function dockerImageTarballName(image: string): string {
  return `${createHash('sha256').update(image).digest('hex').slice(0, 24)}.tar`;
}

async function fileExists(file: string): Promise<boolean> {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}

async function pullImage(docker: Docker, image: string): Promise<void> {
  const stream = await docker.pull(image);
  await new Promise<void>((resolve, reject) => {
    docker.modem.followProgress(stream, (err: Error | null) =>
      err ? reject(err) : resolve(),
    );
  });
}

class ImageTooLargeError extends Error {
  constructor(
    readonly image: string,
    readonly sizeMb: number,
    readonly maxMb: number,
  ) {
    super(`${image} is ${sizeMb} MB, over the ${maxMb} MB limit`);
  }
}

/**
 * Pull the image with the host's Docker and save it as a tarball. The host never runs it;
 * runs load it into their own daemon. An image the host didn't have before is removed
 * again afterwards, so only the tarball takes space. An image over `maxMb` isn't saved.
 */
async function saveTarball(
  docker: Docker,
  image: string,
  destination: string,
  maxMb: number,
): Promise<void> {
  const hadImage = await imageExists(docker, image);
  if (!hadImage) {
    await pullImage(docker, image);
  }
  // Its own name per download: two worker processes (both often pid 1 in their own
  // containers) sharing STORAGE_DIR must never write into the same file
  const partial = `${destination}.${randomUUID()}${PARTIAL_SUFFIX}`;
  try {
    const { Size } = await docker.getImage(image).inspect();
    const sizeMb = Math.ceil(Size / BYTES_PER_MB);
    if (sizeMb > maxMb) {
      throw new ImageTooLargeError(image, sizeMb, maxMb);
    }
    const tar = await docker.getImage(image).get();
    await pipeline(tar, createWriteStream(partial));
    await fs.rename(partial, destination);
  } finally {
    await fs.rm(partial, { force: true });
    if (!hadImage) {
      await docker
        .getImage(image)
        .remove()
        .catch(() => undefined);
    }
  }
}

/**
 * The tarball of each image, pulled and saved on the host the first time any run asks
 * for it (one process at a time per image). Runs have no network of their own, so this is
 * how a grader gets the images it starts. A tag is saved once: a newer push of
 * postgres:17 isn't picked up until the cached file is removed (see
 * removeDockerImageTarball and pruneDockerImageTarballs).
 */
export async function ensureDockerImageTarballs(
  docker: Docker,
  images: string[],
  maxMb: number,
): Promise<DockerImageTarball[]> {
  const dir = getDockerImagesDir();
  await fs.mkdir(dir, { recursive: true });
  const tarballs: DockerImageTarball[] = [];
  for (const image of images) {
    // Checked when saved too, but older configs may still name one
    if (!isAllowedImage(image)) {
      throw new GradingError(
        `The Docker image "${image}" is not allowed; use an image from a public registry`,
      );
    }
    const name = dockerImageTarballName(image);
    const hostPath = path.join(dir, name);
    if (!(await fileExists(hostPath))) {
      try {
        await buildOnce(
          `docker-image-tarball:${image}`,
          () => saveTarball(docker, image, hostPath, maxMb),
          { isBuilt: () => fileExists(hostPath) },
        );
      } catch (err) {
        if (err instanceof ImageTooLargeError) {
          throw new GradingError(
            `The Docker image "${image}" is ${err.sizeMb} MB, over the platform's image limit of ${err.maxMb} MB`,
            { cause: err },
          );
        }
        throw new GradingError(
          `The Docker image "${image}" could not be downloaded. Check its name in the grader config's Docker images.`,
          { cause: err },
        );
      }
    }
    // Touched on every use, so pruning keeps what runs still use
    const now = new Date();
    await fs.utimes(hostPath, now, now).catch(() => undefined);
    tarballs.push({
      image,
      hostPath,
      containerPath: `${CONTAINER_DOCKER_IMAGES_DIR}/${name}`,
    });
  }
  return tarballs;
}

/** Delete a cached tarball (e.g. one a run couldn't load), so the next run downloads it again. */
export async function removeDockerImageTarball(
  hostPath: string,
): Promise<void> {
  await fs.rm(hostPath, { force: true });
}

/**
 * Delete cached tarballs that no grader config or lab lists any more and that no run has
 * used for `unusedMs`, and downloads left unfinished for that long. A run already using a
 * deleted file keeps its open copy; a later run downloads the image again.
 */
export async function pruneDockerImageTarballs(
  referencedImages: Iterable<string>,
  unusedMs: number,
  now = Date.now(),
): Promise<{ removed: number; removedBytes: number; kept: number }> {
  const keep = new Set(
    [...referencedImages].map((image) => dockerImageTarballName(image)),
  );
  const dir = getDockerImagesDir();
  let names: string[];
  try {
    names = await fs.readdir(dir);
  } catch {
    return { removed: 0, removedBytes: 0, kept: 0 };
  }
  let removed = 0;
  let removedBytes = 0;
  let kept = 0;
  for (const name of names) {
    const file = path.join(dir, name);
    const partial = name.endsWith(PARTIAL_SUFFIX);
    if (!partial && keep.has(name)) {
      kept++;
      continue;
    }
    try {
      const stat = await fs.stat(file);
      if (!stat.isFile() || now - stat.mtimeMs < unusedMs) {
        kept++;
        continue;
      }
      await fs.rm(file, { force: true });
      removed++;
      removedBytes += stat.size;
    } catch {
      // Gone already (another process pruned or replaced it)
    }
  }
  return { removed, removedBytes, kept };
}
