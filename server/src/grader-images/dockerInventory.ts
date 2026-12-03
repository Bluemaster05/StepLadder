import type Docker from 'dockerode';
import {
  diskSpace,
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
    return {
      rootDir,
      disk: rootDir ? await diskSpace(rootDir) : null,
      ...parseDf(df),
      ...kept,
      error: null,
    };
  } catch (err) {
    return {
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
