import type Docker from 'dockerode';
import { promises as fs } from 'fs';
import * as path from 'path';
import { describe, it, expect, afterAll, beforeEach, vi } from 'vitest';
import {
  buildError,
  ensurePlatformImage,
  isApprovedGraderImage,
  platformImageFor,
  type PlatformImage,
} from './graderImages';
import { stub } from '../test-utils/stub';
import { memoryBuildLockStore } from '../test-utils/memoryBuildLock';
import { setBuildLockStore } from './imageBuildLock';
import { APPROVED_GRADER_IMAGES } from '../grader-configs/graderImageCatalog';

type ProgressDone = (err: Error | null, output: unknown[]) => void;

describe('platformImageFor', () => {
  it('tags the image by name and a hash of its Dockerfile', () => {
    const image = platformImageFor('node:20-bullseye');
    expect(image.tag).toMatch(
      /^stepladder-grader-node-20-bullseye:[0-9a-f]{12}$/,
    );
    expect(image.dockerfile).toContain('FROM node:20-bullseye');
    expect(image.dockerfile).toContain('strace');
  });

  it('gives the same tag every time, so an unchanged image is never rebuilt', () => {
    expect(platformImageFor('node:20-bullseye').tag).toBe(
      platformImageFor('node:20-bullseye').tag,
    );
  });

  it('keeps the node:20-bullseye tag, so existing setup images still find their parent', () => {
    expect(platformImageFor('node:20-bullseye').tag).toBe(
      'stepladder-grader-node-20-bullseye:e2970fadaa2e',
    );
  });

  it.each(APPROVED_GRADER_IMAGES)(
    'builds %s from its public image and adds strace',
    (image) => {
      const { tag, dockerfile } = platformImageFor(image);
      expect(dockerfile.startsWith(`FROM ${image}\n`)).toBe(true);
      expect(dockerfile).toMatch(/apt-get install .*\bstrace\b/);
      expect(tag).toMatch(/^stepladder-grader-[a-z0-9-]+:[0-9a-f]{12}$/);
    },
  );

  it('gives every approved image its own tag', () => {
    const tags = APPROVED_GRADER_IMAGES.map(
      (image) => platformImageFor(image).tag,
    );
    expect(new Set(tags).size).toBe(tags.length);
  });

  it('adds python3 and a uid 1000 node user where the base image lacks them', () => {
    const ubuntu = platformImageFor('ubuntu:24.04').dockerfile;
    expect(ubuntu).toMatch(/apt-get install .*\bpython3\b/);
    // Ubuntu's own uid 1000 user goes first, so node can take that uid
    expect(ubuntu.indexOf('userdel --remove ubuntu')).toBeGreaterThan(-1);
    expect(ubuntu.indexOf('userdel --remove ubuntu')).toBeLessThan(
      ubuntu.indexOf('useradd --uid 1000'),
    );
    expect(platformImageFor('python:3.12-slim-trixie').dockerfile).toContain(
      'useradd --uid 1000 --gid node',
    );
    // The Node images already have the node user
    expect(platformImageFor('node:24-trixie').dockerfile).not.toContain(
      'useradd',
    );
  });
});

describe('isApprovedGraderImage', () => {
  it('accepts approved images only', () => {
    expect(isApprovedGraderImage('node:20-bullseye')).toBe(true);
    expect(isApprovedGraderImage('ubuntu:24.04')).toBe(true);
    expect(isApprovedGraderImage('ubuntu:latest')).toBe(false);
    expect(isApprovedGraderImage('evil/image:latest')).toBe(false);
  });
});

describe('buildError', () => {
  it('finds the error Docker reported in the build output', () => {
    expect(
      buildError([{ stream: 'Step 1/2' }, { error: 'apt-get failed' }]),
    ).toBe('apt-get failed');
  });

  it('is null for a clean build', () => {
    expect(buildError([{ stream: 'Successfully built' }, 'odd', null])).toBe(
      null,
    );
  });
});

afterAll(() => setBuildLockStore(null));

describe('ensurePlatformImage', () => {
  const image: PlatformImage = {
    tag: 'stepladder-grader-test:abc123',
    dockerfile: 'FROM scratch\n',
  };
  const inspect = vi.fn<() => Promise<unknown>>();
  const buildImage =
    vi.fn<
      (
        context: { context: string; src: string[] },
        options: { t: string },
      ) => Promise<unknown>
    >();
  const followProgress = vi.fn<(stream: unknown, done: ProgressDone) => void>();
  const docker = stub<Docker>({
    getImage: vi.fn(() => ({ inspect })),
    buildImage,
    modem: { followProgress },
  });
  const notFound = Object.assign(new Error('no such image'), {
    statusCode: 404,
  });
  let dockerfileSeen: string | null;

  beforeEach(() => {
    vi.clearAllMocks();
    // Builds lock their tag in Redis; a Map stands in for it here
    setBuildLockStore(memoryBuildLockStore());
    dockerfileSeen = null;
    inspect.mockRejectedValue(notFound);
    buildImage.mockImplementation(async ({ context }) => {
      dockerfileSeen = await fs.readFile(
        path.join(context, 'Dockerfile'),
        'utf8',
      );
      return 'build-stream';
    });
    followProgress.mockImplementation((_stream, done) =>
      done(null, [{ stream: 'Successfully built' }]),
    );
  });

  it('does nothing when the image already exists', async () => {
    inspect.mockResolvedValue({ Id: 'sha256:abc' });
    await ensurePlatformImage(docker, image);
    expect(buildImage).not.toHaveBeenCalled();
  });

  it('builds a missing image from its Dockerfile and waits for the build', async () => {
    await ensurePlatformImage(docker, image);

    expect(buildImage).toHaveBeenCalledWith(
      { context: expect.any(String), src: ['Dockerfile'] },
      { t: image.tag },
    );
    expect(dockerfileSeen).toBe(image.dockerfile);
    expect(followProgress).toHaveBeenCalledWith(
      'build-stream',
      expect.any(Function),
    );
  });

  it('removes the temporary build folder afterwards', async () => {
    await ensurePlatformImage(docker, image);
    const { context } = buildImage.mock.calls[0][0];
    await expect(fs.access(context)).rejects.toThrow();
  });

  it('builds only once when several runs need the image at the same time', async () => {
    let finish: () => void = () => undefined;
    followProgress.mockImplementation((_stream, done) => {
      finish = () => done(null, []);
    });

    const first = ensurePlatformImage(docker, image);
    const second = ensurePlatformImage(docker, image);
    await vi.waitFor(() => expect(followProgress).toHaveBeenCalled());
    finish();
    await Promise.all([first, second]);

    expect(buildImage).toHaveBeenCalledTimes(1);
  });

  it('does not build an image another process built while this one waited for the lock', async () => {
    // The other process's build finished: the lock is free and the image exists
    inspect.mockRejectedValueOnce(notFound).mockResolvedValue({ Id: 'sha' });
    await ensurePlatformImage(docker, image);
    expect(buildImage).not.toHaveBeenCalled();
  });

  it('builds again later if an earlier build failed', async () => {
    followProgress.mockImplementationOnce((_stream, done) =>
      done(null, [{ error: 'network down' }]),
    );
    await expect(ensurePlatformImage(docker, image)).rejects.toThrow();

    await ensurePlatformImage(docker, image);
    expect(buildImage).toHaveBeenCalledTimes(2);
  });

  it('reports an error Docker gave in the build output', async () => {
    followProgress.mockImplementation((_stream, done) =>
      done(null, [{ error: 'apt-get failed' }]),
    );
    await expect(ensurePlatformImage(docker, image)).rejects.toThrow(
      'Building grader image stepladder-grader-test:abc123 failed: apt-get failed',
    );
  });

  it('reports a broken build stream', async () => {
    followProgress.mockImplementation((_stream, done) =>
      done(new Error('stream reset'), []),
    );
    await expect(ensurePlatformImage(docker, image)).rejects.toThrow(
      'failed: stream reset',
    );
  });

  it.each([
    [
      'a non-404 status',
      Object.assign(new Error('daemon'), { statusCode: 500 }),
    ],
    ['no status', new Error('socket closed')],
    ['a non-object', 'plain failure'],
  ])(
    'passes on an inspect failure with %s without building',
    async (_label, failure) => {
      inspect.mockRejectedValue(failure);
      await expect(ensurePlatformImage(docker, image)).rejects.toBe(failure);
      expect(buildImage).not.toHaveBeenCalled();
    },
  );
});
