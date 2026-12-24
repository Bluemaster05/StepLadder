import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import type Docker from 'dockerode';
import { APPROVED_GRADER_IMAGES } from '../grader-configs/graderImageCatalog';
import {
  type DiskSpace,
  diskSpace,
  type DockerHostFootprint,
  type DockerImageRecord,
  type DockerSnapshot,
} from '../storage/storageSnapshot';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : 0;
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function strings(value: unknown): string[] {
  return list(value).filter((item): item is string => typeof item === 'string');
}

/** A dangling image has no tags, or only Docker's `<none>:<none>` placeholder. */
export function realTags(tags: string[]): string[] {
  return tags.filter((tag) => tag !== '<none>:<none>');
}

/** One image from `docker system df`, or null if it isn't shaped like one. */
export function parseDfImage(value: unknown): DockerImageRecord | null {
  if (!isRecord(value) || typeof value.Id !== 'string') return null;
  const created = num(value.Created);
  return {
    id: value.Id,
    tags: realTags(strings(value.RepoTags)),
    sizeBytes: num(value.Size),
    // -1 when Docker didn't work it out
    sharedBytes: num(value.SharedSize),
    containers: num(value.Containers),
    createdAt: new Date(created * 1000).toISOString(),
  };
}

/** `docker system df -v`, in the shape the storage page keeps. */
export function parseDf(
  df: unknown,
): Pick<
  DockerSnapshot,
  'layersBytes' | 'images' | 'buildCache' | 'containers'
> {
  const root = isRecord(df) ? df : {};
  const images = list(root.Images)
    .map(parseDfImage)
    .filter((image): image is DockerImageRecord => image !== null)
    .sort((a, b) => b.sizeBytes - a.sizeBytes);
  const cache = list(root.BuildCache).filter(isRecord);
  const containers = list(root.Containers).filter(isRecord);
  return {
    layersBytes: num(root.LayersSize),
    images,
    buildCache: {
      entries: cache.length,
      bytes: cache.reduce((sum, entry) => sum + num(entry.Size), 0),
      reclaimableBytes: cache
        .filter((entry) => entry.InUse !== true && entry.Shared !== true)
        .reduce((sum, entry) => sum + num(entry.Size), 0),
    },
    containers: {
      total: containers.length,
      stopped: containers.filter((c) => c.State !== 'running').length,
      bytes: containers.reduce((sum, c) => sum + num(c.SizeRw), 0),
    },
  };
}

/** Free and total space from `df -kP` output, or null. */
export function parseDfOutput(output: string, path: string): DiskSpace | null {
  const line = output
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .pop();
  const fields = line?.split(/\s+/) ?? [];
  // Filesystem 1024-blocks Used Available Capacity Mounted-on
  const blocks = Number(fields[1]);
  const used = Number(fields[2]);
  const available = Number(fields[3]);
  if (
    fields.length < 6 ||
    !Number.isFinite(blocks) ||
    !Number.isFinite(used) ||
    !Number.isFinite(available)
  ) {
    return null;
  }
  return {
    path,
    freeBytes: available * 1024,
    totalBytes: blocks * 1024,
    usedBytes: used * 1024,
  };
}

/** Where Docker Desktop keeps its virtual disk file on this machine, if it's here. */
export function dockerDesktopDiskDirs(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  if (platform === 'win32' && env.LOCALAPPDATA) {
    const wsl = path.join(env.LOCALAPPDATA, 'Docker', 'wsl');
    return [path.join(wsl, 'disk'), path.join(wsl, 'data')];
  }
  if (platform === 'darwin' && env.HOME) {
    return [
      path.join(
        env.HOME,
        'Library/Containers/com.docker.docker/Data/vms/0/data',
      ),
    ];
  }
  return [];
}

/**
 * A VM's disk can't hold more than the host drive under its file has free. Cap the free
 * space by that drive's, and say so when the drive is the limit.
 */
export function capByHost(vm: DiskSpace, host: DiskSpace | null): DiskSpace {
  if (!host || host.freeBytes >= vm.freeBytes) return vm;
  return { ...vm, freeBytes: host.freeBytes, limitedByHostPath: host.path };
}

async function dockerDesktopHostDisk(): Promise<DiskSpace | null> {
  for (const dir of dockerDesktopDiskDirs()) {
    const disk = await diskSpace(dir);
    if (disk) return disk;
  }
  return null;
}

/** Docker Desktop's virtual disk files: WSL's .vhdx on Windows, Docker.raw on macOS. */
export function isDockerDiskFile(name: string): boolean {
  return /\.vhdx$/i.test(name) || name === 'Docker.raw';
}

/**
 * Where Docker's data takes space on this machine. On a Linux host that's its data root,
 * holding the images, build cache and containers Docker reported. On Docker Desktop it's
 * the virtual disk file(s), whatever is inside them.
 */
async function hostFootprint(
  rootDir: string | null,
  dockerBytes: number,
): Promise<DockerHostFootprint | null> {
  const hostname = os.hostname();
  if (rootDir && (await diskSpace(rootDir))) {
    try {
      const stat = await fs.stat(rootDir);
      return {
        hostname,
        dev: stat.dev,
        path: rootDir,
        kind: 'DATA_ROOT',
        bytes: dockerBytes,
      };
    } catch {
      return null;
    }
  }
  let largest: { path: string; dev: number; bytes: number } | null = null;
  let bytes = 0;
  for (const dir of dockerDesktopDiskDirs()) {
    const entries = await fs.readdir(dir).catch(() => []);
    for (const name of entries.filter(isDockerDiskFile)) {
      const file = path.join(dir, name);
      const stat = await fs.stat(file).catch(() => null);
      if (!stat?.isFile()) continue;
      // A sparse file (Docker.raw) takes its allocated blocks, not its apparent size
      const size =
        stat.blocks > 0 ? Math.min(stat.size, stat.blocks * 512) : stat.size;
      bytes += size;
      if (!largest || size > largest.bytes) {
        largest = { path: file, dev: stat.dev, bytes: size };
      }
    }
  }
  return largest
    ? {
        hostname,
        dev: largest.dev,
        path: largest.path,
        kind: 'DISK_FILE',
        bytes,
      }
    : null;
}

const DF_TIMEOUT_MS = 30_000;
const MOUNT = '/docker-root';

/** An image already on the host that has `df`: a platform image, else an approved base. */
export function imageWithDf(images: DockerImageRecord[]): string | null {
  const tags = images.flatMap((image) => image.tags);
  return (
    tags.find((tag) => tag.startsWith('stepladder-grader-')) ??
    tags.find((tag) =>
      APPROVED_GRADER_IMAGES.some((approved) => approved === tag),
    ) ??
    null
  );
}

/**
 * The disk holding Docker's data root. Read directly when the worker shares a filesystem
 * with Docker (Linux, worker on the host). Otherwise (Docker Desktop's VM, or a worker in
 * a container) a throwaway container from an image already on the host runs `df` on it,
 * with no network and the folder mounted read-only.
 */
async function dockerRootDisk(
  docker: Docker,
  rootDir: string,
  images: DockerImageRecord[],
): Promise<DiskSpace | null> {
  const direct = await diskSpace(rootDir);
  if (direct) return direct;
  const image = imageWithDf(images);
  if (!image) return null;
  let container: Docker.Container | null = null;
  try {
    container = await docker.createContainer({
      Image: image,
      Cmd: ['df', '-kP', MOUNT],
      User: '0',
      NetworkDisabled: true,
      HostConfig: {
        Binds: [`${rootDir}:${MOUNT}:ro`],
        NetworkMode: 'none',
      },
    });
    const run = container;
    await run.start();
    await Promise.race([
      run.wait(),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('df timed out')), DF_TIMEOUT_MS),
      ),
    ]);
    const logs = await run.logs({ stdout: true, stderr: false });
    // Without a TTY each chunk has an 8-byte header; keep the text
    const text = demux(logs);
    const vm = parseDfOutput(text, rootDir);
    return vm ? capByHost(vm, await dockerDesktopHostDisk()) : null;
  } catch {
    return null;
  } finally {
    await container?.remove({ force: true }).catch(() => undefined);
  }
}

/** Docker's multiplexed log stream (8-byte frame headers) as plain text. */
export function demux(buffer: Buffer): string {
  const parts: Buffer[] = [];
  let offset = 0;
  while (offset + 8 <= buffer.length) {
    const size = buffer.readUInt32BE(offset + 4);
    parts.push(buffer.subarray(offset + 8, offset + 8 + size));
    offset += 8 + size;
  }
  return Buffer.concat(parts).toString('utf8');
}

/** What Docker has on disk now. Keeps the last cleanup and removal from `previous`. */
export async function takeDockerInventory(
  docker: Docker,
  previous: DockerSnapshot | null,
): Promise<DockerSnapshot> {
  const kept = {
    lastCleanup: previous?.lastCleanup ?? null,
    lastRemoval: previous?.lastRemoval ?? null,
  };
  try {
    const [df, info] = await Promise.all([
      docker.df() as Promise<unknown>,
      docker.info() as Promise<unknown>,
    ]);
    const rootDir =
      isRecord(info) && typeof info.DockerRootDir === 'string'
        ? info.DockerRootDir
        : null;
    const ncpu = isRecord(info) ? num(info.NCPU) : 0;
    const memTotal = isRecord(info) ? num(info.MemTotal) : 0;
    const hostResources =
      ncpu > 0 && memTotal > 0
        ? {
            cpuCores: Math.round(ncpu),
            memoryMb: Math.round(memTotal / (1024 * 1024)),
          }
        : null;
    const parsed = parseDf(df);
    return {
      host: await hostFootprint(
        rootDir,
        parsed.layersBytes + parsed.buildCache.bytes + parsed.containers.bytes,
      ),
      hostResources,
      rootDir,
      disk: rootDir
        ? await dockerRootDisk(docker, rootDir, parsed.images)
        : null,
      ...parsed,
      ...kept,
      error: null,
    };
  } catch (err) {
    return {
      host: previous?.host ?? null,
      hostResources: previous?.hostResources ?? null,
      rootDir: previous?.rootDir ?? null,
      disk: previous?.disk ?? null,
      layersBytes: previous?.layersBytes ?? 0,
      images: previous?.images ?? [],
      buildCache: previous?.buildCache ?? {
        entries: 0,
        bytes: 0,
        reclaimableBytes: 0,
      },
      containers: previous?.containers ?? { total: 0, stopped: 0, bytes: 0 },
      ...kept,
      error: `Couldn't read Docker's disk use: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/** `docker image prune` (dangling only) and `docker builder prune`. */
export async function pruneDangling(docker: Docker) {
  const images: unknown = await docker.pruneImages({
    filters: JSON.stringify({ dangling: ['true'] }),
  });
  const imageResult = isRecord(images) ? images : {};
  let buildCacheBytesReclaimed = 0;
  try {
    const cache: unknown = await docker.pruneBuilder();
    buildCacheBytesReclaimed = isRecord(cache) ? num(cache.SpaceReclaimed) : 0;
  } catch {
    // Older engines without BuildKit have no builder cache to prune
  }
  return {
    imagesDeleted: list(imageResult.ImagesDeleted).filter(
      (entry) => isRecord(entry) && typeof entry.Deleted === 'string',
    ).length,
    imageBytesReclaimed: num(imageResult.SpaceReclaimed),
    buildCacheBytesReclaimed,
  };
}
