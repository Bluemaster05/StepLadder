import { Logger } from '@nestjs/common';
import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NetworkAccessEnum } from '../grader-configs/enums/networkAccess.enum';
import { StudentNetworkEnum } from '../grader-configs/enums/studentNetwork.enum';
import { makeConfig } from '../test-utils/zipFixtures';
import type * as DockerRunner from './dockerRunner';
import type { JobFiles } from './prepareWorkspace';

type Start = typeof DockerRunner.GradingContainer.start;

const h = vi.hoisted(() => ({
  // Everything that happened, in order
  calls: [] as string[],
  start: vi.fn<Start>(),
  createVolume: vi.fn<(options: { Name: string }) => Promise<void>>(),
  removeVolume: vi.fn<(name: string) => Promise<void>>(),
  listVolumes: vi.fn<(options: object) => Promise<{ Volumes: object[] }>>(),
}));

vi.mock('./dockerRunner', async (importOriginal) => ({
  ...(await importOriginal<typeof DockerRunner>()),
  GradingContainer: { start: h.start },
  getDocker: () => ({
    createVolume: h.createVolume,
    listVolumes: h.listVolumes,
    getVolume: (name: string) => ({ remove: () => h.removeVolume(name) }),
  }),
}));

import { GradingPair, removeUnusedGradingVolumes } from './gradingPair';

/** Stands in for a container, writing down what is done to it. */
function fakeContainer(role: string) {
  const step = (name: string) => () => {
    h.calls.push(`${role} ${name}`);
    return Promise.resolve();
  };
  return {
    id: `${role}-id`,
    prepare: step('prepare'),
    waitForHelper: step('waitForHelper'),
    restart: step('restart'),
    resetWorkspace: step('resetWorkspace'),
    remove: step('remove'),
  } as unknown as DockerRunner.GradingContainer;
}

const image = { tag: 'platform', graderBaked: false };
let files: JobFiles;

beforeEach(async () => {
  vi.resetAllMocks();
  h.calls.length = 0;
  h.start.mockImplementation((_files, _config, _image, options) =>
    Promise.resolve(fakeContainer(options?.pair?.role ?? 'neither')),
  );
  h.createVolume.mockResolvedValue(undefined);
  h.removeVolume.mockImplementation(() => {
    h.calls.push('remove volume');
    return Promise.resolve();
  });
  files = {
    jobDir: await fs.mkdtemp(path.join(os.tmpdir(), 'grading-pair-')),
    graderZip: '/data/grader.zip',
    studentZip: '/data/student.zip',
    studentFile: null,
    hasTextAnswer: false,
  };
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(files.jobDir, { recursive: true, force: true });
});

const start = (
  overrides: Partial<Parameters<typeof GradingPair.start>[0]> = {},
) =>
  GradingPair.start({
    files,
    config: makeConfig(),
    graderImage: image,
    studentImage: image,
    ...overrides,
  });

describe('GradingPair', () => {
  it('keeps the submission from the grader container', async () => {
    await start({
      files: {
        ...files,
        studentFile: { hostPath: '/data/upload', name: 'a.txt' },
      },
    });

    const [graderFiles, , , options] = h.start.mock.calls[0];
    expect(graderFiles).toMatchObject({ studentZip: null, studentFile: null });
    expect(options?.pair).toMatchObject({ role: 'grader' });
    expect(
      await fs.readFile(path.join(files.jobDir, 'submission'), 'utf8'),
    ).toMatch(/^#!.*python3[^]*\/stepladder\/submission\.sock/);
  });

  it("gives the student container its own memory and none of the grader's access", async () => {
    await start({
      config: makeConfig({
        memoryMb: 2048,
        networkAccess: NetworkAccessEnum.FULL,
        recordActivity: true,
        studentMemoryMb: 300,
      }),
    });

    const [, config, , options] = h.start.mock.calls[1];
    expect(config).toMatchObject({
      memoryMb: 300,
      networkAccess: NetworkAccessEnum.NONE,
      recordActivity: false,
    });
    expect(options?.pair).toMatchObject({ role: 'student', networkFrom: null });
  });

  it("joins the grader's network only when asked", async () => {
    await start({
      config: makeConfig({ studentNetwork: StudentNetworkEnum.GRADER }),
    });
    expect(h.start.mock.calls[1][3]?.pair).toMatchObject({
      networkFrom: 'grader-id',
    });
  });

  it('gives the grader the submission when the config shares it', async () => {
    await start({ config: makeConfig({ shareSubmission: true }) });
    expect(h.start.mock.calls[0][0]).toMatchObject({
      studentZip: '/data/student.zip',
    });
  });

  it('labels both containers and gives them the same lifetime', async () => {
    const container = { labels: { session: '7' }, lifetimeSeconds: 99 };
    await start({ container });
    expect(h.start.mock.calls).toHaveLength(2);
    for (const [, , , options] of h.start.mock.calls) {
      expect(options).toMatchObject(container);
    }
  });

  it('refuses a student image that has the tests built in', async () => {
    await expect(
      start({ studentImage: { tag: 'grader', graderBaked: true } }),
    ).rejects.toThrow('cannot use an image with the grader');
    expect(h.start).not.toHaveBeenCalled();
  });

  it('gives Docker to the grader only', async () => {
    await start({
      config: makeConfig({ allowDocker: true, dockerImages: 'postgres:17' }),
    });
    expect(h.start.mock.calls[0][1]).toMatchObject({
      allowDocker: true,
      dockerImages: 'postgres:17',
    });
    expect(h.start.mock.calls[1][1]).toMatchObject({
      allowDocker: false,
      dockerImages: null,
    });
  });

  it('removes the grader container and volume when the student one fails', async () => {
    h.start
      .mockResolvedValueOnce(fakeContainer('grader'))
      .mockRejectedValueOnce(new Error('no room'));

    await expect(start()).rejects.toThrow('no room');
    expect(h.calls).toEqual(['grader remove', 'remove volume']);
  });

  it('waits for the helper before laying out the submission', async () => {
    await (await start()).prepare();
    expect(h.calls.filter((call) => call.startsWith('student'))).toEqual([
      'student waitForHelper',
      'student prepare',
    ]);
    expect(h.calls).toContain('grader prepare');
  });

  it("stops the student's programs before it resets either side", async () => {
    await (await start()).reset();
    expect(h.calls[0]).toBe('student restart');
    expect(h.calls).toEqual(
      expect.arrayContaining(['student prepare', 'grader resetWorkspace']),
    );
  });

  it('removes the volume last, and only logs when that fails', async () => {
    const error = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    const pair = await start();
    await pair.remove();
    expect(h.calls.at(-1)).toBe('remove volume');
    expect(error).not.toHaveBeenCalled();

    h.removeVolume.mockRejectedValue(new Error('in use'));
    await expect(pair.remove()).resolves.toBeUndefined();
    expect(error).toHaveBeenCalled();
  });
});

describe('removeUnusedGradingVolumes', () => {
  it('removes old ones, and goes on when one fails', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    const now = Date.parse('2026-12-30T12:00:00Z');
    h.listVolumes.mockResolvedValue({
      Volumes: [
        { Name: 'busy', CreatedAt: '2026-12-30T10:00:00Z' },
        { Name: 'old', CreatedAt: '2026-12-30T11:49:00Z' },
        { Name: 'new', CreatedAt: '2026-12-30T11:55:00Z' },
        { Name: 'unknown' },
      ],
    });
    h.removeVolume.mockRejectedValueOnce(new Error('in use'));

    await expect(removeUnusedGradingVolumes(now)).resolves.toBe(1);
    expect(h.removeVolume.mock.calls).toEqual([['busy'], ['old']]);
    expect(h.listVolumes).toHaveBeenCalledWith({
      filters: { label: ['stepladder.grading-volume'], dangling: ['true'] },
    });
  });
});
