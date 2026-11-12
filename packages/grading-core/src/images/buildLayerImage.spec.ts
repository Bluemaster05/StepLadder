import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import type Docker from 'dockerode';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { GRADER_EXTRACT_SCRIPT } from '../run/prepareScript';
import { stub } from '../test-utils/stub';
import {
  buildLayerImage,
  BuildTimeoutError,
  type LayerBuild,
  TeacherBuildError,
} from './buildLayerImage';
import { GraderImageKindEnum } from './graderImageKind';

const MB = 1024 * 1024;
const limits = { maxBuildSeconds: 60, maxBuildMemoryMb: 1024, maxImageMb: 100 };

type FinishCallback = (err: Error | null, output: unknown[]) => void;
type ProgressCallback = (event: unknown) => void;

/** A Docker client whose build reports `events`, then finishes with `outcome`. */
function fakeDocker(
  options: {
    events?: unknown[];
    output?: unknown[];
    error?: Error;
    sizeBytes?: number;
    hang?: boolean;
  } = {},
) {
  const seenContext: string[] = [];
  const remove = vi.fn(async () => {});
  const buildImage = vi.fn(
    async (
      context: { context: string; src: string[] },
      opts: { abortSignal: AbortSignal },
    ) => {
      // Read the context while it exists; it is removed after the build
      for (const name of context.src) {
        seenContext.push(
          `${name}:${await fs.readFile(path.join(context.context, name), 'utf8')}`,
        );
      }
      return { signal: opts.abortSignal };
    },
  );
  const followProgress = vi.fn(
    (
      stream: { signal: AbortSignal },
      onFinished: FinishCallback,
      onProgress: ProgressCallback,
    ) => {
      for (const event of options.events ?? []) onProgress(event);
      if (options.hang) {
        stream.signal.addEventListener('abort', () =>
          onFinished(new Error('aborted'), []),
        );
        return;
      }
      onFinished(options.error ?? null, options.output ?? []);
    },
  );
  const docker = stub<Docker>({
    buildImage,
    modem: { followProgress },
    getImage: vi.fn(() => ({
      inspect: vi.fn(() =>
        Promise.resolve({ Size: options.sizeBytes ?? 10 * MB }),
      ),
      remove,
    })),
  });
  return { docker, buildImage, followProgress, remove, seenContext };
}

const setupLayer: LayerBuild = {
  tag: 'stepladder-setup:abc',
  kind: GraderImageKindEnum.SETUP,
  dockerfile: 'FROM base\nRUN echo hi\n',
};

describe('buildLayerImage', () => {
  let root: string;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'build-layer-spec-'));
  });

  afterEach(async () => {
    vi.useRealTimers();
    await fs.rm(root, { recursive: true, force: true });
  });

  it('builds a setup layer from its Dockerfile, held to the build limits', async () => {
    const { docker, buildImage, seenContext } = fakeDocker({ sizeBytes: 42 });

    await expect(
      buildLayerImage(
        docker,
        { ...setupLayer, labels: { 'stepladder.build': '7' } },
        { limits, force: true },
      ),
    ).resolves.toEqual({ sizeBytes: 42 });

    expect(seenContext).toEqual(['Dockerfile:FROM base\nRUN echo hi\n']);
    expect(buildImage.mock.calls[0][1]).toMatchObject({
      t: 'stepladder-setup:abc',
      memory: 1024 * MB,
      memswap: 1024 * MB,
      nocache: true,
      labels: { 'stepladder.build': '7' },
    });
  });

  it('puts the grader zip and its extract script in a grader layer', async () => {
    const graderZip = path.join(root, 'grader.zip');
    await fs.writeFile(graderZip, 'zip-bytes');
    const { docker, seenContext } = fakeDocker();

    await buildLayerImage(
      docker,
      { ...setupLayer, kind: GraderImageKindEnum.GRADER, graderZip },
      { limits },
    );

    expect(seenContext).toEqual([
      'Dockerfile:FROM base\nRUN echo hi\n',
      'grader.zip:zip-bytes',
      `extract.py:${GRADER_EXTRACT_SCRIPT}`,
    ]);
  });

  it('passes the build output to onLog', async () => {
    const { docker } = fakeDocker({
      events: [
        { stream: 'Step 1/2\n' },
        { status: 'Pulling' },
        { error: 'oops' },
      ],
    });
    const chunks: string[] = [];

    await buildLayerImage(docker, setupLayer, {
      limits,
      onLog: (chunk) => chunks.push(chunk),
    });

    expect(chunks).toEqual(['Step 1/2\n', 'Pulling\n', 'oops\n']);
  });

  it.each([
    [
      undefined,
      'No grading file is recorded for this image; upload the grader again',
    ],
    [
      '/missing/grader.zip',
      'The grading file for this image is missing; upload the grader again',
    ],
  ])('refuses a grader layer whose zip is %s', async (graderZip, message) => {
    const { docker, buildImage } = fakeDocker();
    const build = buildLayerImage(
      docker,
      { ...setupLayer, kind: GraderImageKindEnum.GRADER, graderZip },
      { limits },
    );
    await expect(build).rejects.toThrow(new TeacherBuildError(message));
    expect(buildImage).not.toHaveBeenCalled();
  });

  it('blames the teacher for a command that failed', async () => {
    const { docker } = fakeDocker({
      output: [
        {
          error: "The command '/bin/sh -c exit 3' returned a non-zero code: 3",
        },
      ],
    });
    await expect(
      buildLayerImage(docker, setupLayer, { limits }),
    ).rejects.toBeInstanceOf(TeacherBuildError);
  });

  it('passes on a failure of Docker itself', async () => {
    const failure = new Error('connect ENOENT');
    const { docker } = fakeDocker({ error: failure });
    await expect(buildLayerImage(docker, setupLayer, { limits })).rejects.toBe(
      failure,
    );
  });

  it('removes an image over the size limit', async () => {
    const { docker, remove } = fakeDocker({ sizeBytes: 101 * MB });
    await expect(
      buildLayerImage(docker, setupLayer, { limits }),
    ).rejects.toThrow('The image is 101 MB, over the platform limit of 100 MB');
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('stops a build that runs past the time limit', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { docker, followProgress } = fakeDocker({ hang: true });

    const build = buildLayerImage(docker, setupLayer, { limits });
    const caught = build.catch((err: unknown) => err);
    // Let the context be written and the build start before the clock moves
    await vi.waitFor(() => expect(followProgress).toHaveBeenCalled());
    await vi.advanceTimersByTimeAsync(60_000);

    const err = await caught;
    expect(err).toBeInstanceOf(BuildTimeoutError);
    expect(err).toMatchObject({
      message: 'The build took longer than 60 seconds (the platform limit)',
    });
  });

  it('removes its build context afterwards', async () => {
    const before = await fs.readdir(os.tmpdir());
    const { docker } = fakeDocker();
    await buildLayerImage(docker, setupLayer, { limits });
    const left = (await fs.readdir(os.tmpdir())).filter(
      (name) => name.startsWith('grader-build-') && !before.includes(name),
    );
    expect(left).toEqual([]);
  });
});
