import type Docker from 'dockerode';
import { createHash } from 'crypto';
import { createWriteStream, promises as fs } from 'fs';
import * as path from 'path';
import { pipeline } from 'stream/promises';
import { getDockerImagesDir } from '../common/functions/storagePaths';
import { buildOnce, imageExists } from './graderImages';
import { GradingError } from './gradingError';

/** Where a run's Docker images are mounted, read-only, for its daemon to load. */
export const CONTAINER_DOCKER_IMAGES_DIR = '/opt/stepladder/docker-images';

/** A cached image tarball on the host, and where a run mounts it. */
export interface DockerImageTarball {
  image: string;
  hostPath: string;
  containerPath: string;
}

function tarballName(image: string): string {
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

/**
 * Pull the image with the host's Docker and save it as a tarball. The host never runs it;
 * runs load it into their own daemon. An image the host didn't have before is removed
 * again afterwards, so only the tarball takes space.
 */
async function saveTarball(
  docker: Docker,
  image: string,
  destination: string,
): Promise<void> {
  const hadImage = await imageExists(docker, image);
  if (!hadImage) {
    await pullImage(docker, image);
  }
  const partial = `${destination}.${process.pid}.partial`;
  try {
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
 * postgres:17 isn't picked up until the cached file is deleted.
 */
export async function ensureDockerImageTarballs(
  docker: Docker,
  images: string[],
): Promise<DockerImageTarball[]> {
  const dir = getDockerImagesDir();
  await fs.mkdir(dir, { recursive: true });
  const tarballs: DockerImageTarball[] = [];
  for (const image of images) {
    const name = tarballName(image);
    const hostPath = path.join(dir, name);
    if (!(await fileExists(hostPath))) {
      try {
        await buildOnce(
          `docker-image-tarball:${image}`,
          () => saveTarball(docker, image, hostPath),
          { isBuilt: () => fileExists(hostPath) },
        );
      } catch (err) {
        throw new GradingError(
          `The Docker image "${image}" could not be downloaded. Check its name in the grader config's Docker images.`,
          { cause: err },
        );
      }
    }
    tarballs.push({
      image,
      hostPath,
      containerPath: `${CONTAINER_DOCKER_IMAGES_DIR}/${name}`,
    });
  }
  return tarballs;
}
