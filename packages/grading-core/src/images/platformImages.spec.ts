import type Docker from 'dockerode';
import { promises as fs } from 'fs';
import * as path from 'path';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  buildError,
  ensurePlatformImage,
  isApprovedGraderImage,
  platformImageFor,
  type PlatformImage,
} from './platformImages';
import { stub } from '../test-utils/stub';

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
});

describe('isApprovedGraderImage', () => {
  it('accepts approved images only', () => {
    expect(isApprovedGraderImage('node:20-bullseye')).toBe(true);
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

    expect(buildImage).toHaveBeenCalledTimes(1);
    const [buildContext, buildOptions] = buildImage.mock.calls[0];
    expect(buildContext).toMatchObject({ src: ['Dockerfile'] });
    expect(buildOptions).toEqual({ t: image.tag });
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
