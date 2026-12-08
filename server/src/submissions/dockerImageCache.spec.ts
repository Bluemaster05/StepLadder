import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { PassThrough } from 'stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type Docker from 'dockerode';

// The cross-process build lock needs Redis; here each build just runs
const graderImages = vi.hoisted(() => ({
  buildOnce: vi.fn((_tag: string, build: () => Promise<void>) => build()),
  imageExists: vi.fn<(docker: unknown, tag: string) => Promise<boolean>>(),
}));
vi.mock('./graderImages', () => graderImages);

import {
  dockerImageTarballName,
  ensureDockerImageTarballs,
  pruneDockerImageTarballs,
  removeDockerImageTarball,
} from './dockerImageCache';
import { GradingError } from './gradingError';

const MB = 1024 * 1024;
let storage: string;
let imagesDir: string;

/** A host Docker whose images are `sizeMb` big and save as `content`. */
function fakeDocker(sizeMb: number, content = 'tar bytes') {
  const image = {
    inspect: vi.fn(() => Promise.resolve({ Size: sizeMb * MB })),
    get: vi.fn(() => {
      const stream = new PassThrough();
      stream.end(content);
      return Promise.resolve(stream);
    }),
    remove: vi.fn(() => Promise.resolve()),
  };
  const docker = {
    pull: vi.fn(() => Promise.resolve(new PassThrough())),
    getImage: vi.fn(() => image),
    modem: {
      followProgress: vi.fn(
        (_stream: unknown, done: (err: Error | null) => void) => done(null),
      ),
    },
  };
  // Only the parts dockerImageCache uses
  return { docker: docker as unknown as Docker, raw: docker, image };
}

beforeEach(async () => {
  storage = await fs.mkdtemp(path.join(os.tmpdir(), 'docker-images-spec-'));
  imagesDir = path.join(storage, 'docker-images');
  vi.stubEnv('STORAGE_DIR', storage);
  graderImages.imageExists.mockResolvedValue(false);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  await fs.rm(storage, { recursive: true, force: true });
});

describe('ensureDockerImageTarballs', () => {
  it('pulls, saves and mounts each image, then drops the host copy', async () => {
    const { docker, raw, image } = fakeDocker(100);

    const [tarball] = await ensureDockerImageTarballs(
      docker,
      ['postgres:17'],
      4096,
    );

    const name = dockerImageTarballName('postgres:17');
    expect(tarball).toEqual({
      image: 'postgres:17',
      hostPath: path.join(imagesDir, name),
      containerPath: `/opt/stepladder/docker-images/${name}`,
    });
    expect(await fs.readFile(tarball.hostPath, 'utf8')).toBe('tar bytes');
    expect(raw.pull).toHaveBeenCalledWith('postgres:17');
    expect(image.remove).toHaveBeenCalled();
    // Nothing half-written is left behind
    expect(await fs.readdir(imagesDir)).toEqual([name]);
  });

  it('writes each download to its own uniquely named file first', async () => {
    const { docker } = fakeDocker(100);
    const writes: string[] = [];
    const rename = vi.spyOn(fs, 'rename');

    await ensureDockerImageTarballs(docker, ['postgres:17'], 4096);

    for (const [from] of rename.mock.calls) writes.push(String(from));
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatch(/\.tar\.[0-9a-f-]{36}\.partial$/);
    rename.mockRestore();
  });

  it('keeps an image the host already had', async () => {
    graderImages.imageExists.mockResolvedValue(true);
    const { docker, raw, image } = fakeDocker(100);

    await ensureDockerImageTarballs(docker, ['postgres:17'], 4096);

    expect(raw.pull).not.toHaveBeenCalled();
    expect(image.remove).not.toHaveBeenCalled();
  });

  it('reuses a saved tarball', async () => {
    const { docker, raw } = fakeDocker(100);
    await ensureDockerImageTarballs(docker, ['postgres:17'], 4096);
    raw.pull.mockClear();

    await ensureDockerImageTarballs(docker, ['postgres:17'], 4096);

    expect(raw.pull).not.toHaveBeenCalled();
  });

  it('refuses an image over the size cap, keeping nothing of it', async () => {
    const { docker, image } = fakeDocker(5000);

    const err = await ensureDockerImageTarballs(docker, ['huge:1'], 4096).catch(
      (e: unknown) => e,
    );

    expect(err).toBeInstanceOf(GradingError);
    expect(err instanceof Error ? err.message : '').toContain(
      '5000 MB, over the platform',
    );
    expect(image.get).not.toHaveBeenCalled();
    expect(image.remove).toHaveBeenCalled();
    expect(await fs.readdir(imagesDir)).toEqual([]);
  });

  it('turns a failed pull into an error the student can read', async () => {
    const { docker, raw } = fakeDocker(100);
    raw.pull.mockRejectedValue(new Error('manifest unknown'));

    await expect(
      ensureDockerImageTarballs(docker, ['nope:1'], 4096),
    ).rejects.toThrow('The Docker image "nope:1" could not be downloaded');
  });
});

describe('removeDockerImageTarball', () => {
  it('deletes the file, and is fine when it is already gone', async () => {
    const { docker } = fakeDocker(100);
    const [tarball] = await ensureDockerImageTarballs(
      docker,
      ['postgres:17'],
      4096,
    );

    await removeDockerImageTarball(tarball.hostPath);
    await removeDockerImageTarball(tarball.hostPath);

    expect(await fs.readdir(imagesDir)).toEqual([]);
  });
});

describe('pruneDockerImageTarballs', () => {
  const DAY = 24 * 60 * 60 * 1000;

  async function file(name: string, ageMs: number, now: number) {
    const target = path.join(imagesDir, name);
    await fs.writeFile(target, 'x'.repeat(10));
    const time = new Date(now - ageMs);
    await fs.utimes(target, time, time);
  }

  it('deletes old tarballs nothing lists, and old unfinished downloads', async () => {
    const now = Date.now();
    await fs.mkdir(imagesDir, { recursive: true });
    const listed = dockerImageTarballName('postgres:17');
    const unlistedOld = dockerImageTarballName('redis:7');
    const unlistedNew = dockerImageTarballName('mongo:8');
    await file(listed, 30 * DAY, now);
    await file(unlistedOld, 2 * DAY, now);
    await file(unlistedNew, 60 * 1000, now);
    await file(`${listed}.0a1b.partial`, 2 * DAY, now);

    const result = await pruneDockerImageTarballs(['postgres:17'], DAY, now);

    expect(result).toEqual({ removed: 2, removedBytes: 20, kept: 2 });
    expect((await fs.readdir(imagesDir)).sort()).toEqual(
      [listed, unlistedNew].sort(),
    );
  });

  it('does nothing before any image was saved', async () => {
    await expect(pruneDockerImageTarballs([], DAY)).resolves.toEqual({
      removed: 0,
      removedBytes: 0,
      kept: 0,
    });
  });
});
