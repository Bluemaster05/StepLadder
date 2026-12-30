import { EventEmitter } from 'events';
import { Logger } from '@nestjs/common';
import { promises as fsp, type StatsFs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import type { Writable } from 'stream';
import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  vi,
  type Mock,
  type MockInstance,
} from 'vitest';
import type Docker from 'dockerode';
import type { ResolvedGraderConfig } from '../grader-configs/graderConfigStore';
import { NetworkAccessEnum } from '../grader-configs/enums/networkAccess.enum';
import { stub } from '../test-utils/stub';
import { GradingError } from './gradingError';
import { type JobFiles, prepareScriptArgs } from './prepareWorkspace';
import { PREPARE_SCRIPT } from './prepareScript';
import { ActivityStatusEnum, SNAPSHOT_SCRIPT, traceSet } from './activityLog';

/** The parts of a dockerode Exec that GradingContainer uses. */
interface FakeExec {
  start: Mock<(options: Docker.ExecStartOptions) => Promise<EventEmitter>>;
  inspect: Mock<() => Promise<{ ExitCode: number | null | undefined }>>;
}

/** A scriptable stand-in for the dockerode client, its container and its execs. */
const h = vi.hoisted(() => {
  const state = {
    ctorArgs: [] as unknown[][],
  };
  const container = {
    start: vi.fn<() => Promise<void>>(),
    exec: vi.fn<(options: Docker.ExecCreateOptions) => Promise<FakeExec>>(),
    kill: vi.fn<() => Promise<void>>(),
    remove: vi.fn<(options: { force: boolean }) => Promise<void>>(),
    restart: vi.fn<(options: { t: number }) => Promise<void>>(),
    inspect: vi.fn<() => Promise<{ State: { Running: boolean } }>>(),
  };
  const docker = {
    createContainer:
      vi.fn<
        (options: Docker.ContainerCreateOptions) => Promise<typeof container>
      >(),
    info: vi.fn<() => Promise<{ Runtimes?: Record<string, unknown> }>>(),
    listContainers:
      vi.fn<(options: object) => Promise<{ Id: string; Created: number }[]>>(),
    getContainer: vi.fn<
      (id: string) => {
        inspect: () => Promise<{ State: { FinishedAt: string } }>;
        remove: (options: { force: boolean }) => Promise<void>;
      }
    >(),
    modem: {
      demuxStream:
        vi.fn<
          (stream: EventEmitter, stdout: Writable, stderr: Writable) => void
        >(),
    },
  };
  return { state, container, docker };
});

// Building platform images is covered in graderImages.spec.ts
const ensurePlatformImage = vi.hoisted(() =>
  vi.fn<(docker: unknown, image: { tag: string }) => Promise<void>>(),
);
vi.mock('./graderImages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./graderImages')>()),
  ensurePlatformImage,
}));

// Pulling and saving images is the host's job, not covered here
const ensureDockerImageTarballs = vi.hoisted(() =>
  vi.fn<
    (
      docker: unknown,
      images: string[],
      maxMb: number,
    ) => Promise<{ image: string; hostPath: string; containerPath: string }[]>
  >(),
);
const removeDockerImageTarball = vi.hoisted(() =>
  vi.fn<(hostPath: string) => Promise<void>>(),
);
vi.mock('./dockerImageCache', () => ({
  ensureDockerImageTarballs,
  removeDockerImageTarball,
}));

vi.mock('dockerode', () => ({
  default: class FakeDocker {
    constructor(...args: unknown[]) {
      h.state.ctorArgs.push(args);
      return h.docker;
    }
  },
}));

import {
  CappedOutput,
  DOCKER_DISK_CHECK_MS,
  DOCKER_LOAD_TIMEOUT_SECONDS,
  DOCKER_START_TIMEOUT_SECONDS,
  dockerStartupSeconds,
  GRADING_CONTAINER_LABEL,
  GradingContainer,
  MAX_SAVED_ACTIVITY_LOG_BYTES,
  MAX_ZIP_ENTRIES,
  MIN_FREE_HOST_DISK_MB,
  PREPARE_TIMEOUT_SECONDS,
  removeStoppedContainers,
  warmGraderImages,
} from './dockerRunner';
import { platformImageFor } from './graderImages';

const PLATFORM_TAG = platformImageFor('node:20-bullseye').tag;

const MAX_STREAM_BYTES = 256 * 1024;
const LOG_DRAIN_MS = 2000;
const TIMEOUT_GRACE_SECONDS = 15;
const MB = 1024 * 1024;

/** What one exec does: the output it writes, how its stream ends, and its exit code. */
interface ExecScript {
  // A list is written as separate chunks
  stdout?: string | Buffer | (string | Buffer)[];
  stderr?: string | Buffer;
  // 'never' leaves the stream open, as a grader that hangs would
  ending?: 'end' | 'close' | 'error' | 'never';
  // End the stream this long after it starts, instead of straight away
  endAfterMs?: number;
  // End the stream when the container is killed
  endOnKill?: boolean;
  exitCode?: number | null;
}

let scripts: ExecScript[] = [];
let streams: EventEmitter[] = [];
const streamScripts = new Map<EventEmitter, ExecScript>();

function scriptExecs(...next: ExecScript[]) {
  scripts.push(...next);
}

function makeConfig(
  overrides: Partial<ResolvedGraderConfig> = {},
): ResolvedGraderConfig {
  return {
    configId: 1,
    name: 'Test config',
    isSystemDefault: false,
    image: 'node:20-bullseye',
    networkAccess: NetworkAccessEnum.NONE,
    timeoutSeconds: 30,
    memoryMb: 512,
    requestedTimeoutSeconds: 30,
    requestedMemoryMb: 512,
    inputFilePath: 'teachers/assignment.json',
    outputFilePath: 'out/out.json',
    reportFilePath: null,
    studentDir: 'student',
    graderDir: 'teachers',
    textAnswerFileName: 'answer.txt',
    command: 'bash teachers/run.sh',
    workingDir: '.',
    unwrapSingleFolder: true,
    recordActivity: false,
    recordFileOpens: false,
    ...overrides,
  };
}

function makeFiles(overrides: Partial<JobFiles> = {}): JobFiles {
  return {
    jobDir: '/tmp/submission-7',
    graderZip: '/data/grading-files/grader-1.zip',
    studentZip: '/data/submissions/student-7.zip',
    studentFile: null,
    hasTextAnswer: false,
    ...overrides,
  };
}

/** The options of the nth container.exec call. */
function execOptions(call = 0): Docker.ExecCreateOptions {
  return h.container.exec.mock.calls[call][0];
}

/** The nth exec GradingContainer created. */
async function createdExec(call = 0): Promise<FakeExec> {
  const result = h.container.exec.mock.results[call];
  if (result.type !== 'return') {
    throw new Error('container.exec did not return');
  }
  return result.value;
}

/** The options GradingContainer created its container with. */
function createOptions(): Docker.ContainerCreateOptions {
  return h.docker.createContainer.mock.calls[0][0];
}

function hostConfig(): Docker.HostConfig {
  return createOptions().HostConfig ?? {};
}

function endStream(stream: EventEmitter, script: ExecScript) {
  const ending = script.ending ?? 'end';
  if (ending === 'error') {
    stream.emit('error', new Error('exec stream broke'));
  } else if (ending !== 'never') {
    stream.emit(ending);
  }
}

let loggerError: MockInstance<Logger['error']>;

beforeEach(() => {
  vi.clearAllMocks();
  scripts = [];
  streams = [];
  streamScripts.clear();

  ensurePlatformImage.mockResolvedValue(undefined);
  h.docker.createContainer.mockResolvedValue(h.container);
  h.container.start.mockResolvedValue(undefined);
  h.container.remove.mockResolvedValue(undefined);
  h.container.inspect.mockResolvedValue({ State: { Running: true } });
  h.container.kill.mockImplementation(() => {
    for (const stream of streams) {
      if (streamScripts.get(stream)?.endOnKill) {
        stream.emit('end');
      }
    }
    return Promise.resolve();
  });
  h.container.exec.mockImplementation(() => {
    const script: ExecScript = scripts.shift() ?? { exitCode: 0 };
    const exec: FakeExec = {
      start: vi.fn<(options: Docker.ExecStartOptions) => Promise<EventEmitter>>(
        () => {
          const stream = new EventEmitter();
          streams.push(stream);
          streamScripts.set(stream, script);
          return Promise.resolve(stream);
        },
      ),
      inspect: vi.fn(() =>
        Promise.resolve({
          ExitCode: 'exitCode' in script ? script.exitCode : 0,
        }),
      ),
    };
    return Promise.resolve(exec);
  });
  h.docker.modem.demuxStream.mockImplementation(
    (stream: EventEmitter, stdout: Writable, stderr: Writable) => {
      const script = streamScripts.get(stream) ?? {};
      const chunks =
        script.stdout === undefined
          ? []
          : Array.isArray(script.stdout)
            ? script.stdout
            : [script.stdout];
      for (const chunk of chunks) stdout.write(chunk);
      if (script.stderr !== undefined) stderr.write(script.stderr);
      if (script.endAfterMs !== undefined) {
        setTimeout(() => endStream(stream, script), script.endAfterMs);
      } else {
        endStream(stream, script);
      }
    },
  );

  loggerError = vi
    .spyOn(Logger.prototype, 'error')
    .mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  loggerError.mockRestore();
});

it('creates the Docker client for this platform when the module loads', () => {
  expect(h.state.ctorArgs).toHaveLength(1);
  const expected =
    process.platform === 'win32'
      ? []
      : [{ socketPath: '/var/run/docker.sock' }];
  expect(h.state.ctorArgs[0]).toEqual(expected);
});

describe('CappedOutput', () => {
  async function writeAll(out: CappedOutput, chunks: (string | Buffer)[]) {
    for (const chunk of chunks) {
      await new Promise<void>((resolve, reject) =>
        out.write(chunk, (err) => (err ? reject(err) : resolve())),
      );
    }
  }

  it('keeps everything that fits within the limit', async () => {
    const out = new CappedOutput(10);
    await writeAll(out, ['hello', ' you']);

    expect(out.text()).toBe('hello you');
    expect(out.buffer()).toEqual(Buffer.from('hello you'));
    expect(out.truncated).toBe(false);
  });

  it('keeps exactly the limit without marking it truncated', async () => {
    const out = new CappedOutput(5);
    await writeAll(out, ['hel', 'lo']);

    expect(out.text()).toBe('hello');
    expect(out.truncated).toBe(false);
  });

  it('cuts the chunk that crosses the limit and drops later ones', async () => {
    const out = new CappedOutput(5);
    await writeAll(out, ['abc', 'defg', 'hij']);

    expect(out.text()).toBe('abcde');
    expect(out.truncated).toBe(true);
  });

  it('marks output truncated when written after it is already full', async () => {
    const out = new CappedOutput(3);
    await writeAll(out, ['abc']);
    expect(out.truncated).toBe(false);

    await writeAll(out, ['d']);
    expect(out.text()).toBe('abc');
    expect(out.truncated).toBe(true);
  });

  it('defaults to a 256 KB limit', async () => {
    const out = new CappedOutput();
    await writeAll(out, [Buffer.alloc(MAX_STREAM_BYTES, 'a')]);
    expect(out.truncated).toBe(false);

    await writeAll(out, ['b']);
    expect(out.buffer()).toHaveLength(MAX_STREAM_BYTES);
    expect(out.truncated).toBe(true);
  });

  it('decodes the kept bytes as UTF-8', async () => {
    const out = new CappedOutput();
    await writeAll(out, [Buffer.from('héllo ✓', 'utf8')]);
    expect(out.text()).toBe('héllo ✓');
  });
});

describe('GradingContainer.start', () => {
  it('creates a locked-down container that idles while execs do the work', async () => {
    const files = makeFiles();
    const config = makeConfig();

    await GradingContainer.start(files, config);

    expect(h.docker.createContainer).toHaveBeenCalledTimes(1);
    const scratch = 'rw,exec,nosuid,size=512m,mode=1777';
    expect(h.docker.createContainer).toHaveBeenCalledWith({
      Image: PLATFORM_TAG,
      Entrypoint: ['sleep'],
      // prepare time + grader time + grace + a minute
      Cmd: [String(PREPARE_TIMEOUT_SECONDS + 30 + TIMEOUT_GRACE_SECONDS + 60)],
      Env: ['HOME=/tmp'],
      WorkingDir: '/workspace',
      Labels: { [GRADING_CONTAINER_LABEL]: 'true' },
      HostConfig: {
        Binds: [
          '/tmp/submission-7:/grading-input/job:ro',
          '/data/grading-files/grader-1.zip:/grading-files/grader.zip:ro',
          '/data/submissions/student-7.zip:/grading-files/student.zip:ro',
        ],
        Tmpfs: {
          '/workspace': scratch,
          '/tmp': scratch,
          // Root's alone, so the grader user can't open the job folder inside it
          '/grading-input': 'rw,noexec,nosuid,size=64k,mode=0700',
        },
        ReadonlyRootfs: true,
        NetworkMode: 'none',
        Memory: 512 * MB,
        MemorySwap: 512 * MB,
        NanoCpus: 1_000_000_000,
        CpuShares: 512,
        PidsLimit: 128,
        AutoRemove: false,
        SecurityOpt: ['no-new-privileges'],
        CapDrop: ['ALL'],
        // Root's platform steps only; the uid-1000 grader has no capabilities
        CapAdd: ['CHOWN', 'DAC_OVERRIDE'],
      },
    });
    expect(h.container.start).toHaveBeenCalledTimes(1);
    expect(h.container.remove).not.toHaveBeenCalled();
  });

  it('mounts every host path read-only', async () => {
    await GradingContainer.start(makeFiles(), makeConfig());

    const HostConfig = hostConfig();
    expect(HostConfig.Binds).toHaveLength(3);
    for (const bind of HostConfig.Binds ?? []) {
      expect(bind).toMatch(/:ro$/);
    }
  });

  it('leaves out the student zip mount when there is no student zip', async () => {
    await GradingContainer.start(
      makeFiles({ studentZip: null, hasTextAnswer: true }),
      makeConfig(),
    );

    const HostConfig = hostConfig();
    expect(HostConfig.Binds).toEqual([
      '/tmp/submission-7:/grading-input/job:ro',
      '/data/grading-files/grader-1.zip:/grading-files/grader.zip:ro',
    ]);
  });

  it('sizes memory, swap, CPU cap, scratch space and lifetime from the config', async () => {
    await GradingContainer.start(
      makeFiles(),
      makeConfig({ memoryMb: 1024, cpuLimit: 1.5, timeoutSeconds: 200 }),
    );

    const options = createOptions();
    const scratch = 'rw,exec,nosuid,size=1024m,mode=1777';
    expect(options.HostConfig?.Tmpfs).toEqual({
      '/workspace': scratch,
      '/tmp': scratch,
      '/grading-input': 'rw,noexec,nosuid,size=64k,mode=0700',
    });
    expect(options.HostConfig?.Memory).toBe(1024 * MB);
    expect(options.HostConfig?.MemorySwap).toBe(1024 * MB);
    expect(options.HostConfig?.NanoCpus).toBe(1_500_000_000);
    expect(options.Cmd).toEqual([
      String(PREPARE_TIMEOUT_SECONDS + 200 + TIMEOUT_GRACE_SECONDS + 60),
    ]);
  });

  it('gives the container a bridge network for full network access', async () => {
    await GradingContainer.start(
      makeFiles(),
      makeConfig({ networkAccess: NetworkAccessEnum.FULL }),
    );

    const HostConfig = hostConfig();
    expect(HostConfig.NetworkMode).toBe('bridge');
  });

  it('refuses an image that is no longer approved before touching Docker', async () => {
    const attempt = GradingContainer.start(
      makeFiles(),
      makeConfig({ image: 'evil/image:latest' }),
    );

    await expect(attempt).rejects.toBeInstanceOf(GradingError);
    await expect(attempt).rejects.toThrow(
      'The grader image "evil/image:latest" is no longer approved; pick another image in the step\'s grader config',
    );
    expect(ensurePlatformImage).not.toHaveBeenCalled();
    expect(h.docker.createContainer).not.toHaveBeenCalled();
  });

  it('makes sure the platform image is built before creating the container', async () => {
    const order: string[] = [];
    ensurePlatformImage.mockImplementation(() => {
      order.push('ensure');
      return Promise.resolve();
    });
    h.docker.createContainer.mockImplementation(() => {
      order.push('create');
      return Promise.resolve(h.container);
    });

    await GradingContainer.start(makeFiles(), makeConfig());

    expect(ensurePlatformImage).toHaveBeenCalledWith(
      h.docker,
      platformImageFor('node:20-bullseye'),
    );
    expect(order).toEqual(['ensure', 'create']);
  });

  it('fails without creating a container when the image cannot be built', async () => {
    const buildFailure = new Error('Building grader image failed');
    ensurePlatformImage.mockRejectedValue(buildFailure);

    await expect(
      GradingContainer.start(makeFiles(), makeConfig()),
    ).rejects.toBe(buildFailure);
    expect(h.docker.createContainer).not.toHaveBeenCalled();
  });

  it('fails without cleanup when the container cannot be created', async () => {
    const createError = new Error('create failed');
    h.docker.createContainer.mockRejectedValue(createError);

    await expect(
      GradingContainer.start(makeFiles(), makeConfig()),
    ).rejects.toBe(createError);
    expect(h.container.remove).not.toHaveBeenCalled();
  });

  it('removes the container and rethrows when it fails to start', async () => {
    const startError = new Error('start failed');
    h.container.start.mockRejectedValue(startError);

    await expect(
      GradingContainer.start(makeFiles(), makeConfig()),
    ).rejects.toBe(startError);
    expect(h.container.remove).toHaveBeenCalledWith({ force: true });
  });

  it('still rethrows the start error when removing the container also fails', async () => {
    const startError = new Error('start failed');
    h.container.start.mockRejectedValue(startError);
    h.container.remove.mockRejectedValue(new Error('remove failed'));

    await expect(
      GradingContainer.start(makeFiles(), makeConfig()),
    ).rejects.toBe(startError);
    expect(loggerError).toHaveBeenCalledWith(
      'Failed to remove grading container',
      expect.stringContaining('remove failed'),
    );
  });
});

describe('GradingContainer.start for a pair', () => {
  const socketVolume = 'pair-volume';
  const startStudent = (
    files: Partial<JobFiles> = {},
    networkFrom: string | null = null,
  ) =>
    GradingContainer.start(makeFiles(files), makeConfig(), undefined, {
      pair: { role: 'student', socketVolume, networkFrom },
    });

  it('gives the grader container the socket, the command and the imports, read-only', async () => {
    await GradingContainer.start(makeFiles(), makeConfig(), undefined, {
      pair: {
        role: 'grader',
        socketVolume,
        commandFile: '/tmp/submission',
        importsDir: '/tmp/imports',
      },
    });

    expect(hostConfig().Binds).toEqual(
      expect.arrayContaining([
        'pair-volume:/stepladder:ro,nocopy',
        '/tmp/submission:/usr/local/bin/submission:ro',
        '/tmp/imports:/opt/stepladder/imports:ro',
        `${path.join('/tmp/imports', 'javascript')}:/node_modules/@stepladder/submission:ro`,
      ]),
    );
    expect(hostConfig().CapAdd).toEqual(['CHOWN', 'DAC_OVERRIDE']);
    expect(createOptions().Env).toContain(
      'PYTHONPATH=/opt/stepladder/imports/python',
    );
  });

  it('mounts the submission alone in the student container', async () => {
    await startStudent();

    expect(hostConfig().Binds).toEqual([
      'pair-volume:/stepladder-helper/socket:nocopy',
      '/data/submissions/student-7.zip:/grading-files/student.zip:ro',
    ]);
    expect(hostConfig().Tmpfs).toMatchObject({
      '/stepladder-helper': expect.stringContaining('mode=0700') as string,
    });
  });

  it("mounts a text answer without the rest of the job's folder", async () => {
    await startStudent({ studentZip: null, hasTextAnswer: true });

    expect(hostConfig().Binds?.[0]).toBe(
      `${path.join('/tmp/submission-7', 'answer.txt')}:/grading-files/answer.txt:ro`,
    );
    expect(hostConfig().Binds).toHaveLength(2);
  });

  it('runs the helper, with only what it needs, and an init to reap for it', async () => {
    await startStudent();

    const { Entrypoint, Cmd, Env } = createOptions();
    expect(Env).toEqual(['HOME=/tmp']);
    expect(Entrypoint).toEqual(['python3']);
    // Isolated: root must not import a module the student left lying around
    expect(Cmd?.slice(0, 3)).toEqual(['-I', '-S', '-c']);
    expect(JSON.parse(Cmd?.at(-1) ?? '')).toMatchObject({
      uid: 1000,
      gid: 1000,
      defaultDir: '/workspace/student',
      lifetimeSeconds: 225,
    });
    expect(hostConfig()).toMatchObject({
      Init: true,
      ReadonlyRootfs: true,
      CapDrop: ['ALL'],
      CapAdd: ['CHOWN', 'DAC_OVERRIDE', 'SETUID', 'SETGID', 'KILL'],
      SecurityOpt: ['no-new-privileges'],
    });
  });

  it.each([
    [null, 'none'],
    ['grader-id', 'container:grader-id'],
  ])('with network from %s uses %s', async (networkFrom, mode) => {
    await startStudent({}, networkFrom);
    expect(hostConfig().NetworkMode).toBe(mode);
  });

  it('prepares the student workspace without the grader', async () => {
    const container = await startStudent();
    await container.prepare();

    const args: unknown = JSON.parse(execOptions().Cmd?.at(-1) ?? '');
    expect(args).toMatchObject({ graderZip: null, inputFrom: null });
  });

  it('fails with a message for the student when the helper never answers', async () => {
    const container = await startStudent();
    scriptExecs({ exitCode: 1, stderr: 'Connection refused' });

    const failed = await container.waitForHelper().catch((err: unknown) => err);
    expect(failed).toBeInstanceOf(GradingError);
    expect(failed).toMatchObject({
      message: 'The container for the submission did not start',
      cause: new Error('Connection refused'),
    });
  });
});

describe('GradingContainer.start with Docker allowed', () => {
  const RUN_IMAGE = {
    tag: 'stepladder-setup:0123456789abcdef',
    graderBaked: false,
  };
  const dockerConfig = (overrides: Partial<ResolvedGraderConfig> = {}) =>
    makeConfig({
      allowDocker: true,
      dockerImages: 'postgres:17',
      ...overrides,
    });

  beforeEach(() => {
    vi.stubEnv('GRADER_DOCKER_ENABLED', 'true');
    removeDockerImageTarball.mockResolvedValue(undefined);
    h.docker.info.mockResolvedValue({
      Runtimes: { runc: {}, 'sysbox-runc': {} },
    });
    ensureDockerImageTarballs.mockImplementation((_docker, images) =>
      Promise.resolve(
        images.map((image, i) => ({
          image,
          hostPath: `/srv/storage/docker-images/${i}.tar`,
          containerPath: `/opt/stepladder/docker-images/${i}.tar`,
        })),
      ),
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const freeDiskMb = (mb: number) =>
    vi
      .spyOn(fsp, 'statfs')
      .mockResolvedValue(stub<StatsFs>({ bavail: mb, bsize: MB }));

  // Runs first: the runner remembers once it has seen Sysbox
  it('fails before creating a container when the host has no Sysbox runtime', async () => {
    h.docker.info.mockResolvedValue({ Runtimes: { runc: {} } });

    await expect(
      GradingContainer.start(makeFiles(), dockerConfig(), RUN_IMAGE),
    ).rejects.toThrow(/missing Sysbox/);
    expect(h.docker.createContainer).not.toHaveBeenCalled();
  });

  it('fails before touching Docker when the server has Docker turned off', async () => {
    vi.stubEnv('GRADER_DOCKER_ENABLED', 'false');

    await expect(
      GradingContainer.start(makeFiles(), dockerConfig(), RUN_IMAGE),
    ).rejects.toBeInstanceOf(GradingError);
    expect(h.docker.info).not.toHaveBeenCalled();
    expect(h.docker.createContainer).not.toHaveBeenCalled();
  });

  it('runs under Sysbox, starts dockerd as root and loads the images', async () => {
    await GradingContainer.start(
      makeFiles(),
      dockerConfig({
        dockerImages: 'postgres:17\nredis:7',
        maxDockerImageMb: 2000,
      }),
      RUN_IMAGE,
    );

    expect(ensureDockerImageTarballs).toHaveBeenCalledWith(
      h.docker,
      ['postgres:17', 'redis:7'],
      2000,
    );
    const HostConfig = hostConfig();
    expect(HostConfig).toMatchObject({
      Runtime: 'sysbox-runc',
      Init: true,
      ReadonlyRootfs: false,
      PidsLimit: 1024,
      NetworkMode: 'none',
      Memory: 512 * MB,
    });
    expect(HostConfig.Privileged).toBeUndefined();
    expect(HostConfig.CapDrop).toBeUndefined();
    expect(HostConfig.Binds).toEqual(
      expect.arrayContaining([
        '/srv/storage/docker-images/0.tar:/opt/stepladder/docker-images/0.tar:ro',
        '/srv/storage/docker-images/1.tar:/opt/stepladder/docker-images/1.tar:ro',
      ]),
    );

    expect(h.container.exec).toHaveBeenCalledTimes(3);
    const start = execOptions(0);
    expect(start.User).toBe('root');
    expect(start.Cmd?.[2]).toContain('dockerd --group 1000');
    expect(execOptions(1)).toMatchObject({
      User: 'root',
      Cmd: [
        'docker',
        'load',
        '-q',
        '-i',
        '/opt/stepladder/docker-images/0.tar',
      ],
    });
    expect(execOptions(2).Cmd?.[4]).toBe('/opt/stepladder/docker-images/1.tar');
    expect(h.container.remove).not.toHaveBeenCalled();
  });

  it('removes the container when the inner Docker daemon does not start', async () => {
    scriptExecs({ exitCode: 4, stderr: 'failed to start daemon' });

    const err = await GradingContainer.start(
      makeFiles(),
      dockerConfig(),
      RUN_IMAGE,
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GradingError);
    expect((err as GradingError).message).toMatch(/did not start/);
    expect(h.container.remove).toHaveBeenCalledWith({ force: true });
  });

  it('deletes a tarball that cannot be loaded, so the next run downloads it again', async () => {
    scriptExecs({ exitCode: 0 }, { exitCode: 1, stderr: 'bad tar' });

    await expect(
      GradingContainer.start(makeFiles(), dockerConfig(), RUN_IMAGE),
    ).rejects.toThrow('The Docker image "postgres:17" could not be loaded');
    expect(removeDockerImageTarball).toHaveBeenCalledWith(
      '/srv/storage/docker-images/0.tar',
    );
    expect(h.container.remove).toHaveBeenCalledWith({ force: true });
  });

  it('keeps the tarball when the container stopped while loading it', async () => {
    scriptExecs({ exitCode: 0 }, { exitCode: null });
    h.container.inspect.mockResolvedValue({ State: { Running: false } });

    await expect(
      GradingContainer.start(makeFiles(), dockerConfig(), RUN_IMAGE),
    ).rejects.toBeInstanceOf(GradingError);
    expect(removeDockerImageTarball).not.toHaveBeenCalled();
  });

  it('gives the container time for Docker to start and every image to load', async () => {
    await GradingContainer.start(
      makeFiles(),
      dockerConfig({ dockerImages: 'postgres:17\nredis:7\nmongo:8' }),
      RUN_IMAGE,
    );

    const startup =
      DOCKER_START_TIMEOUT_SECONDS + 15 + 3 * DOCKER_LOAD_TIMEOUT_SECONDS;
    expect(dockerStartupSeconds(3)).toBe(startup);
    expect(createOptions().Cmd).toEqual([
      String(
        PREPARE_TIMEOUT_SECONDS + 30 + TIMEOUT_GRACE_SECONDS + 60 + startup,
      ),
    ]);
  });

  it("adds Docker's startup to a session's own lifetime too", async () => {
    await GradingContainer.start(makeFiles(), dockerConfig(), RUN_IMAGE, {
      lifetimeSeconds: 1000,
    });

    expect(createOptions().Cmd).toEqual([
      String(1000 + dockerStartupSeconds(1)),
    ]);
  });

  it('stops a run that hides how much disk it uses, or when the host runs out', async () => {
    vi.useFakeTimers();
    freeDiskMb(50_000);
    const hiding = await GradingContainer.start(
      makeFiles(),
      dockerConfig(),
      RUN_IMAGE,
    );
    // du never finishes, e.g. because of millions of files
    scriptExecs(...Array.from({ length: 8 }, () => ({ exitCode: 137 })));
    await vi.advanceTimersByTimeAsync(DOCKER_DISK_CHECK_MS * 7);
    expect(h.container.kill).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(DOCKER_DISK_CHECK_MS);
    expect(h.container.kill).toHaveBeenCalledTimes(1);
    await expect(hiding.run()).rejects.toThrow(/could not be measured/);
    await hiding.remove();

    const other = await GradingContainer.start(
      makeFiles(),
      dockerConfig(),
      RUN_IMAGE,
    );
    freeDiskMb(MIN_FREE_HOST_DISK_MB - 1);
    await vi.advanceTimersByTimeAsync(DOCKER_DISK_CHECK_MS);
    expect(h.container.kill).toHaveBeenCalledTimes(2);
    await expect(other.run()).rejects.toThrow(/almost out of disk/);
    await other.remove();
  });

  it('stops a run that uses more disk than allowed', async () => {
    vi.useFakeTimers();
    freeDiskMb(50_000);
    vi.stubEnv('GRADER_DOCKER_DISK_MB', '10000');
    const grading = await GradingContainer.start(
      makeFiles(),
      dockerConfig(),
      RUN_IMAGE,
    );
    expect(h.container.exec).toHaveBeenCalledTimes(2);

    // First check: under the limit
    scriptExecs({
      stdout: '300\t/\n9000\t/var/lib/docker\n9300\ttotal\n',
    });
    await vi.advanceTimersByTimeAsync(DOCKER_DISK_CHECK_MS);
    expect(execOptions(2).User).toBe('root');
    expect(execOptions(2).Cmd).toEqual(
      expect.arrayContaining(['du', '/', '/var/lib/docker']),
    );
    expect(h.container.kill).not.toHaveBeenCalled();

    // Second check: over it, so the container is killed and the run fails for it
    scriptExecs({ stdout: '12000\ttotal\n', exitCode: 1 });
    await vi.advanceTimersByTimeAsync(DOCKER_DISK_CHECK_MS);
    expect(h.container.kill).toHaveBeenCalledTimes(1);

    await expect(grading.run()).rejects.toThrow(/more than 10000 MB of disk/);
    // No more checks once it has been stopped
    const execs = h.container.exec.mock.calls.length;
    await vi.advanceTimersByTimeAsync(DOCKER_DISK_CHECK_MS * 3);
    expect(h.container.exec).toHaveBeenCalledTimes(execs);
    await grading.remove();
  });

  it('leaves the run alone when the disk is too busy to measure', async () => {
    vi.useFakeTimers();
    const grading = await GradingContainer.start(
      makeFiles(),
      dockerConfig(),
      RUN_IMAGE,
    );
    scriptExecs({ ending: 'never' });
    await vi.advanceTimersByTimeAsync(DOCKER_DISK_CHECK_MS + 61_000);
    expect(h.container.kill).not.toHaveBeenCalled();
    // And it measures again
    expect(h.container.exec.mock.calls.length).toBeGreaterThan(3);
    await grading.remove();
  });

  it('stops measuring disk once the container is removed', async () => {
    vi.useFakeTimers();
    const grading = await GradingContainer.start(
      makeFiles(),
      dockerConfig(),
      RUN_IMAGE,
    );
    await grading.remove();
    const execs = h.container.exec.mock.calls.length;

    await vi.advanceTimersByTimeAsync(DOCKER_DISK_CHECK_MS * 3);
    expect(h.container.exec).toHaveBeenCalledTimes(execs);
  });

  it('leaves configs without Docker locked down as before', async () => {
    await GradingContainer.start(
      makeFiles(),
      makeConfig({ allowDocker: false }),
    );

    expect(hostConfig().Runtime).toBeUndefined();
    expect(hostConfig().CapDrop).toEqual(['ALL']);
    expect(h.docker.info).not.toHaveBeenCalled();
    expect(h.container.exec).not.toHaveBeenCalled();
  });
});

describe('GradingContainer exec plumbing', () => {
  it('attaches output, runs in the workspace with HOME=/tmp, and demuxes the stream', async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({ stdout: 'abc', exitCode: 0 });

    await grading.readFile('out/out.json', 100);

    expect(execOptions()).toEqual({
      Cmd: ['head', '-c', '101', '/workspace/out/out.json'],
      AttachStdout: true,
      AttachStderr: true,
      WorkingDir: '/workspace',
      Env: ['HOME=/tmp'],
      // Platform steps run as root
      User: 'root',
    });
    const exec = await createdExec();
    expect(exec.start).toHaveBeenCalledWith({ hijack: true, stdin: false });
    expect(h.docker.modem.demuxStream).toHaveBeenCalledWith(
      streams[0],
      expect.any(CappedOutput),
      expect.any(CappedOutput),
    );
    expect(exec.inspect).toHaveBeenCalledTimes(1);
  });

  it("treats the stream's 'close' as the exec finishing", async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({ stdout: 'closed', ending: 'close', exitCode: 0 });

    const file = await grading.readFile('out/out.json', 100);

    expect(file?.content.toString()).toBe('closed');
  });

  it('logs a stream error and still reads the exit code', async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({ ending: 'error', exitCode: 3 });

    const result = await grading.run();

    expect(loggerError).toHaveBeenCalledWith(
      'Grading exec stream error',
      expect.stringContaining('exec stream broke'),
    );
    expect(result.exitCode).toBe(3);
    expect(result.timedOut).toBe(false);
  });

  it('propagates a failure to create the exec', async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    const execError = new Error('container is not running');
    h.container.exec.mockRejectedValueOnce(execError);

    await expect(grading.run()).rejects.toBe(execError);
  });

  it('does not kill the container when an exec finishes in time', async () => {
    vi.useFakeTimers();
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({ endAfterMs: 10_000, exitCode: 0 });

    const pending = grading.run();
    await vi.advanceTimersByTimeAsync(10_000);
    await pending;
    // The host timeout was cleared, so nothing fires later
    await vi.advanceTimersByTimeAsync(60_000);

    expect(h.container.kill).not.toHaveBeenCalled();
  });
});

describe('GradingContainer.prepare', () => {
  it('runs the prepare script with the job arguments', async () => {
    const files = makeFiles({ hasTextAnswer: false });
    const config = makeConfig({ memoryMb: 256 });
    const grading = await GradingContainer.start(files, config);
    scriptExecs({ exitCode: 0 });

    await expect(grading.prepare()).resolves.toBeUndefined();

    expect(execOptions().Cmd).toEqual([
      'python3',
      '-I',
      '-S',
      '-c',
      PREPARE_SCRIPT,
      JSON.stringify(
        prepareScriptArgs(files, config, 256 * MB, MAX_ZIP_ENTRIES, {
          uid: 1000,
          gid: 1000,
        }),
      ),
    ]);
    expect(execOptions().WorkingDir).toBe('/workspace');
  });

  it('passes no student zip to the script when there is none', async () => {
    const grading = await GradingContainer.start(
      makeFiles({ studentZip: null, hasTextAnswer: true }),
      makeConfig(),
    );
    scriptExecs({ exitCode: 0 });

    await grading.prepare();

    const args: unknown = JSON.parse(execOptions().Cmd?.at(-1) ?? '');
    expect(args).toMatchObject({
      studentZip: null,
      textAnswer: {
        from: '/grading-input/job/answer.txt',
        to: 'student/answer.txt',
      },
    });
  });

  it("uses the script's last stderr line as the reason for exit code 1", async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({
      stderr: 'Traceback noise\nThe submission is not a valid zip file\n',
      exitCode: 1,
    });

    const attempt = grading.prepare();
    await expect(attempt).rejects.toBeInstanceOf(GradingError);
    await expect(attempt).rejects.toThrow(
      /^The submission is not a valid zip file$/,
    );
  });

  it("uses the script's reason for exit code 2", async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({
      stderr:
        'The grading file is too large once unzipped (more than 512 MB)\n',
      exitCode: 2,
    });

    await expect(grading.prepare()).rejects.toThrow(
      new GradingError(
        'The grading file is too large once unzipped (more than 512 MB)',
      ),
    );
  });

  it('reports a generic failure when exit code 1 comes without a reason', async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({ stderr: '  \n', exitCode: 1 });

    await expect(grading.prepare()).rejects.toThrow(
      new GradingError('Could not unpack the files (exit code 1)'),
    );
  });

  it('reports a generic failure for other exit codes, keeping stderr as the cause', async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({ stderr: 'python3: not found\n', exitCode: 127 });

    const err: unknown = await grading.prepare().catch((e: unknown) => e);

    expect(err).toBeInstanceOf(GradingError);
    expect(err).toHaveProperty(
      'message',
      'Could not unpack the files (exit code 127)',
    );
    expect(err).toHaveProperty('cause.message', 'python3: not found\n');
  });

  it('reports a missing exit code as null', async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({ exitCode: undefined });

    await expect(grading.prepare()).rejects.toThrow(
      new GradingError('Could not unpack the files (exit code null)'),
    );
  });

  it('says the files are too large when the script is OOM-killed (137)', async () => {
    const grading = await GradingContainer.start(
      makeFiles(),
      makeConfig({ memoryMb: 300 }),
    );
    scriptExecs({ stderr: 'Killed\n', exitCode: 137 });

    await expect(grading.prepare()).rejects.toThrow(
      new GradingError(
        'The files are too large once unzipped (more than 300 MB)',
      ),
    );
  });

  it('kills the container and fails when unpacking runs past its time limit', async () => {
    vi.useFakeTimers();
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    h.container.kill.mockRejectedValue(new Error('already stopped'));
    scriptExecs({ ending: 'never', stderr: 'partial\n' });

    const attempt = grading.prepare();
    const assertion = expect(attempt).rejects.toThrow(
      new GradingError(
        `Unpacking the files took longer than ${PREPARE_TIMEOUT_SECONDS} seconds`,
      ),
    );

    await vi.advanceTimersByTimeAsync(PREPARE_TIMEOUT_SECONDS * 1000 - 1);
    expect(h.container.kill).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(h.container.kill).toHaveBeenCalledTimes(1);
    // The stream never ends, so it waits out the log drain
    await vi.advanceTimersByTimeAsync(LOG_DRAIN_MS);

    await assertion;
    const exec = await createdExec();
    expect(exec.inspect).not.toHaveBeenCalled();
  });
});

describe('GradingContainer.run', () => {
  it("runs the command under coreutils timeout in the config's working dir", async () => {
    const grading = await GradingContainer.start(
      makeFiles(),
      makeConfig({
        timeoutSeconds: 45,
        command: 'node teachers/grade.js',
        workingDir: 'teachers',
      }),
    );
    scriptExecs({ exitCode: 0 });

    await grading.run();

    expect(execOptions().Cmd).toEqual([
      'timeout',
      '--kill-after=5',
      '45',
      'bash',
      '-c',
      'node teachers/grade.js',
    ]);
    expect(execOptions().WorkingDir).toBe('/workspace/teachers');
    // Never as root
    expect(execOptions().User).toBe('1000:1000');
  });

  it('kills what the grader left running, in the same exec, when asked to', async () => {
    const grading = await GradingContainer.start(
      makeFiles(),
      makeConfig({ timeoutSeconds: 45, command: 'node grade.js' }),
    );
    scriptExecs({ exitCode: 3 });

    const result = await grading.run(undefined, { stopLeftovers: true });

    const [shell, flag, script, ...rest] = execOptions().Cmd ?? [];
    expect([shell, flag]).toEqual(['sh', '-c']);
    expect(script).toMatch(/kill -9 -1.*exit \$code/);
    expect(rest).toEqual([
      'sh',
      'timeout',
      '--kill-after=5',
      '45',
      'bash',
      '-c',
      'node grade.js',
    ]);
    expect(execOptions().User).toBe('1000:1000');
    expect(result.exitCode).toBe(3);
  });

  it('runs in the workspace itself for working dir "."', async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({ exitCode: 0 });

    await grading.run();

    expect(execOptions().WorkingDir).toBe('/workspace');
  });

  it('refuses a working dir outside the workspace without running anything', async () => {
    const grading = await GradingContainer.start(
      makeFiles(),
      makeConfig({ workingDir: '../etc' }),
    );

    await expect(grading.run()).rejects.toThrow(
      'Config path "../etc" is outside the workspace',
    );
    expect(h.container.exec).not.toHaveBeenCalled();
  });

  it("returns the grader's exit code and output", async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({ stdout: 'all good\n', stderr: 'warning\n', exitCode: 0 });

    await expect(grading.run()).resolves.toEqual({
      exitCode: 0,
      timedOut: false,
      stdout: 'all good\n',
      stderr: 'warning\n',
      stdoutTruncated: false,
      stderrTruncated: false,
      hostKilled: false,
    });
  });

  it('passes a failing exit code through', async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({ stderr: 'boom', exitCode: 1 });

    const result = await grading.run();

    expect(result.exitCode).toBe(1);
    expect(result.timedOut).toBe(false);
    // Untraced runs never look for an activity log
    expect(h.container.exec).toHaveBeenCalledTimes(1);
  });

  it('reports a missing exit code as null without calling it a timeout', async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({ exitCode: undefined });

    const result = await grading.run();

    expect(result.exitCode).toBeNull();
    expect(result.timedOut).toBe(false);
  });

  it('caps each stream at 256 KB and flags the truncation', async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({
      stdout: Buffer.alloc(MAX_STREAM_BYTES + 10, 'x'),
      stderr: 'short',
      exitCode: 0,
    });

    const result = await grading.run();

    expect(result.stdout).toHaveLength(MAX_STREAM_BYTES);
    expect(result.stdoutTruncated).toBe(true);
    expect(result.stderr).toBe('short');
    expect(result.stderrTruncated).toBe(false);
  });

  it('treats exit code 124 from coreutils timeout as a timeout', async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({ stdout: 'partial', exitCode: 124 });

    const result = await grading.run();

    expect(result).toMatchObject({
      exitCode: null,
      timedOut: true,
      stdout: 'partial',
    });
    expect(h.container.kill).not.toHaveBeenCalled();
  });

  it('treats exit code 137 after the full time limit as a timeout', async () => {
    vi.useFakeTimers();
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    // Killed by --kill-after after ignoring the TERM signal
    scriptExecs({ endAfterMs: 35_000, exitCode: 137 });

    const pending = grading.run();
    await vi.advanceTimersByTimeAsync(35_000);
    const result = await pending;

    expect(result.exitCode).toBeNull();
    expect(result.timedOut).toBe(true);
    expect(h.container.kill).not.toHaveBeenCalled();
  });

  it('treats exit code 137 at exactly the time limit as a timeout', async () => {
    vi.useFakeTimers();
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({ endAfterMs: 30_000, exitCode: 137 });

    const pending = grading.run();
    await vi.advanceTimersByTimeAsync(30_000);
    const result = await pending;

    expect(result.timedOut).toBe(true);
  });

  it('keeps exit code 137 before the time limit as a crash, not a timeout', async () => {
    vi.useFakeTimers();
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    // e.g. the grader ran out of memory
    scriptExecs({ endAfterMs: 29_999, exitCode: 137 });

    const pending = grading.run();
    await vi.advanceTimersByTimeAsync(29_999);
    const result = await pending;

    expect(result.exitCode).toBe(137);
    expect(result.timedOut).toBe(false);
  });

  it('kills the container when the grader outlives the host timeout, keeping its output', async () => {
    vi.useFakeTimers();
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({
      ending: 'never',
      endOnKill: true,
      stdout: 'still going',
      stderr: 'err so far',
    });

    const pending = grading.run();
    await vi.advanceTimersByTimeAsync((30 + TIMEOUT_GRACE_SECONDS) * 1000 - 1);
    expect(h.container.kill).not.toHaveBeenCalled();
    // The stream ends as soon as the container is killed, so no drain wait
    await vi.advanceTimersByTimeAsync(1);
    const result = await pending;

    expect(h.container.kill).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      exitCode: null,
      timedOut: true,
      stdout: 'still going',
      stderr: 'err so far',
      stdoutTruncated: false,
      stderrTruncated: false,
      hostKilled: true,
    });
    const exec = await createdExec();
    expect(exec.inspect).not.toHaveBeenCalled();
  });

  it('gives up on the output after the log drain when the stream never ends', async () => {
    vi.useFakeTimers();
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({ ending: 'never' });

    let settled = false;
    const pending = grading.run().then((result) => {
      settled = true;
      return result;
    });
    await vi.advanceTimersByTimeAsync((30 + TIMEOUT_GRACE_SECONDS) * 1000);
    expect(h.container.kill).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(LOG_DRAIN_MS - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    const result = await pending;
    expect(result.timedOut).toBe(true);
    expect(result.exitCode).toBeNull();
  });
});

describe('GradingContainer.start with the activity log on', () => {
  it('adds a root-only /audit folder and the tracing capabilities', async () => {
    await GradingContainer.start(
      makeFiles(),
      makeConfig({ recordActivity: true }),
    );

    const scratch = 'rw,exec,nosuid,size=512m,mode=1777';
    const HostConfig = hostConfig();
    expect(HostConfig.Tmpfs).toEqual({
      '/workspace': scratch,
      '/tmp': scratch,
      '/grading-input': 'rw,noexec,nosuid,size=64k,mode=0700',
      '/audit': 'rw,noexec,nosuid,size=64m,mode=0700',
    });
    expect(HostConfig.CapDrop).toEqual(['ALL']);
    expect(HostConfig.CapAdd).toEqual([
      'CHOWN',
      'DAC_OVERRIDE',
      'SETUID',
      'SETGID',
      'SYS_PTRACE',
    ]);
    // Everything else stays as locked down as an untraced run
    expect(HostConfig.SecurityOpt).toEqual(['no-new-privileges']);
    expect(HostConfig.ReadonlyRootfs).toBe(true);
  });

  it('keeps the audit folder size fixed regardless of the memory limit', async () => {
    await GradingContainer.start(
      makeFiles(),
      makeConfig({ recordActivity: true, memoryMb: 2048 }),
    );

    expect(hostConfig().Tmpfs?.['/audit']).toBe(
      'rw,noexec,nosuid,size=64m,mode=0700',
    );
  });

  it('gives an untraced run no audit folder and no tracing capabilities', async () => {
    // recordFileOpens alone does nothing without recordActivity
    await GradingContainer.start(
      makeFiles(),
      makeConfig({ recordActivity: false, recordFileOpens: true }),
    );

    const HostConfig = hostConfig();
    expect(Object.keys(HostConfig.Tmpfs ?? {})).toEqual([
      '/workspace',
      '/tmp',
      '/grading-input',
    ]);
    expect(HostConfig.CapAdd).toEqual(['CHOWN', 'DAC_OVERRIDE']);
    expect(HostConfig.CapDrop).toEqual(['ALL']);
  });
});

describe('GradingContainer.run with the activity log on', () => {
  function tracedCommand(recordFileOpens: boolean, command: string) {
    return [
      'strace',
      '-f',
      '-tt',
      '-T',
      '--seccomp-bpf',
      '-e',
      `trace=${traceSet(recordFileOpens)}`,
      '-s',
      '256',
      '-o',
      '/audit/activity.log',
      '--',
      '/usr/bin/setpriv',
      '--reuid=1000',
      '--regid=1000',
      '--clear-groups',
      'timeout',
      '--kill-after=5',
      '45',
      'bash',
      '-c',
      command,
    ];
  }

  it('runs the command under strace as root, which starts it as the grader user', async () => {
    const grading = await GradingContainer.start(
      makeFiles(),
      makeConfig({
        recordActivity: true,
        timeoutSeconds: 45,
        command: 'node teachers/grade.js',
        workingDir: 'teachers',
      }),
    );
    scriptExecs({ exitCode: 0 });

    await grading.run();

    expect(execOptions().Cmd).toEqual(
      tracedCommand(false, 'node teachers/grade.js'),
    );
    expect(execOptions().User).toBe('root');
    expect(execOptions().WorkingDir).toBe('/workspace/teachers');
    // A clean exit never needs to check that the log exists
    expect(h.container.exec).toHaveBeenCalledTimes(1);
  });

  it('traces file opens too when the config asks for them', async () => {
    const grading = await GradingContainer.start(
      makeFiles(),
      makeConfig({
        recordActivity: true,
        recordFileOpens: true,
        timeoutSeconds: 45,
      }),
    );
    scriptExecs({ exitCode: 0 });

    await grading.run();

    expect(execOptions().Cmd).toEqual(
      tracedCommand(true, 'bash teachers/run.sh'),
    );
    expect(traceSet(true)).not.toBe(traceSet(false));
    expect(traceSet(true)).toContain('openat');
    expect(traceSet(false)).not.toContain('openat');
  });

  it('fails without blaming the grader when strace could not start', async () => {
    const grading = await GradingContainer.start(
      makeFiles(),
      makeConfig({ recordActivity: true }),
    );
    scriptExecs(
      {
        stderr:
          'strace: test_ptrace_get_syscall_info: PTRACE_TRACEME: Operation not permitted\n',
        exitCode: 1,
      },
      // test -s: the log is missing or empty
      { exitCode: 1 },
    );

    const err: unknown = await grading.run().catch((e: unknown) => e);

    expect(err).toBeInstanceOf(GradingError);
    expect(err).toHaveProperty(
      'message',
      'The activity log could not be started, so the grader did not run',
    );
    expect(err).toHaveProperty(
      'cause.message',
      'strace: test_ptrace_get_syscall_info: PTRACE_TRACEME: Operation not permitted\n',
    );
    expect(h.container.exec).toHaveBeenCalledTimes(2);
    expect(execOptions(1)).toMatchObject({
      Cmd: ['test', '-s', '/audit/activity.log'],
      User: 'root',
      WorkingDir: '/workspace',
    });
  });

  it('passes a failing exit code through when the log was written', async () => {
    const grading = await GradingContainer.start(
      makeFiles(),
      makeConfig({ recordActivity: true }),
    );
    scriptExecs({ stderr: 'tests failed', exitCode: 1 }, { exitCode: 0 });

    const result = await grading.run();

    expect(result).toMatchObject({
      exitCode: 1,
      timedOut: false,
      stderr: 'tests failed',
      hostKilled: false,
    });
    expect(h.container.exec).toHaveBeenCalledTimes(2);
  });

  it('still reports a coreutils timeout (124) as a timeout when the log exists', async () => {
    const grading = await GradingContainer.start(
      makeFiles(),
      makeConfig({ recordActivity: true }),
    );
    scriptExecs({ exitCode: 124 }, { exitCode: 0 });

    const result = await grading.run();

    expect(result).toMatchObject({
      exitCode: null,
      timedOut: true,
      hostKilled: false,
    });
  });

  it('does not look for the log when the host killed the container', async () => {
    vi.useFakeTimers();
    const grading = await GradingContainer.start(
      makeFiles(),
      makeConfig({ recordActivity: true }),
    );
    scriptExecs({ ending: 'never', endOnKill: true });

    const pending = grading.run();
    await vi.advanceTimersByTimeAsync((30 + TIMEOUT_GRACE_SECONDS) * 1000);
    const result = await pending;

    expect(result).toMatchObject({
      exitCode: null,
      timedOut: true,
      hostKilled: true,
    });
    expect(h.container.exec).toHaveBeenCalledTimes(1);
  });
});

describe('GradingContainer.snapshotWorkspace', () => {
  it('lists the workspace with the snapshot script and parses the result', async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    const listing = {
      truncated: false,
      entries: [
        ['teachers', 'dir', 4096, 1],
        ['teachers/grade.js', 'file', 120, 2],
      ],
    };
    scriptExecs({ stdout: JSON.stringify(listing), exitCode: 0 });

    const snapshot = await grading.snapshotWorkspace();

    expect(snapshot).toEqual(listing);
    expect(execOptions()).toMatchObject({
      // Isolated, or root would import a json.py a student left in the workspace
      Cmd: [
        'python3',
        '-I',
        '-S',
        '-c',
        SNAPSHOT_SCRIPT,
        '/workspace',
        '20000',
      ],
      User: 'root',
      WorkingDir: '/workspace',
    });
  });

  it('keeps the truncated flag from the script', async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({
      stdout: JSON.stringify({ truncated: true, entries: [] }),
      exitCode: 0,
    });

    await expect(grading.snapshotWorkspace()).resolves.toEqual({
      truncated: true,
      entries: [],
    });
  });

  it('returns null when the script fails', async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({
      stdout: JSON.stringify({ truncated: false, entries: [] }),
      stderr: 'python3: not found',
      exitCode: 127,
    });

    await expect(grading.snapshotWorkspace()).resolves.toBeNull();
  });

  it('returns null when the listing is larger than 16 MB', async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({ stdout: Buffer.alloc(16 * MB + 1, ' '), exitCode: 0 });

    await expect(grading.snapshotWorkspace()).resolves.toBeNull();
  });

  it('returns null when the output is not the JSON the script writes', async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({ stdout: 'Traceback (most recent call last)', exitCode: 0 });

    await expect(grading.snapshotWorkspace()).resolves.toBeNull();
  });

  it('returns null when the exec times out and the container is killed', async () => {
    vi.useFakeTimers();
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({ ending: 'never', endOnKill: true });

    const pending = grading.snapshotWorkspace();
    await vi.advanceTimersByTimeAsync(60_000);

    await expect(pending).resolves.toBeNull();
    expect(h.container.kill).toHaveBeenCalledTimes(1);
  });
});

describe('GradingContainer.saveActivityLog', () => {
  const FULL_LOG_BYTES = 64 * MB - 64 * 1024;
  let dir: string;
  let destination: string;

  beforeEach(async () => {
    dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'activity-log-spec-'));
    destination = path.join(dir, 'run-1.log.gz');
  });

  afterEach(async () => {
    await fsp.rm(dir, { recursive: true, force: true });
  });

  async function startTraced() {
    return GradingContainer.start(
      makeFiles(),
      makeConfig({ recordActivity: true }),
    );
  }

  it('streams the gzipped log to the destination and calls it RECORDED', async () => {
    const grading = await startTraced();
    scriptExecs(
      { stdout: '12345\n', exitCode: 0 },
      { stdout: 'gzipped bytes', exitCode: 0 },
    );

    const saved = await grading.saveActivityLog(destination);

    expect(saved).toEqual({
      status: ActivityStatusEnum.RECORDED,
      bytes: 'gzipped bytes'.length,
    });
    await expect(fsp.readFile(destination, 'utf8')).resolves.toBe(
      'gzipped bytes',
    );
    expect(execOptions(0)).toMatchObject({
      Cmd: ['stat', '-c', '%s', '/audit/activity.log'],
      User: 'root',
    });
    expect(execOptions(1)).toMatchObject({
      Cmd: ['gzip', '-c', '/audit/activity.log'],
      User: 'root',
    });
  });

  it('is FAILED without creating the file when there is no log to stat', async () => {
    const grading = await startTraced();
    scriptExecs({
      stderr: "stat: cannot statx '/audit/activity.log': No such file",
      exitCode: 1,
    });

    await expect(grading.saveActivityLog(destination)).resolves.toEqual({
      status: ActivityStatusEnum.FAILED,
      bytes: 0,
    });
    expect(h.container.exec).toHaveBeenCalledTimes(1);
    await expect(fsp.access(destination)).rejects.toThrow();
  });

  it('is FAILED, without crashing, when the destination file cannot be written', async () => {
    const grading = await startTraced();
    scriptExecs(
      { stdout: '100\n', exitCode: 0 },
      { stdout: 'gzipped bytes', exitCode: 0 },
    );

    // A missing folder makes the open fail, the same path a full disk takes
    const unwritable = path.join(dir, 'missing', 'run-1.log.gz');
    const saved = await grading.saveActivityLog(unwritable);

    expect(saved.status).toBe(ActivityStatusEnum.FAILED);
  });

  it.each(['', 'not a number\n'])(
    'is FAILED when the log size reads as %j',
    async (stdout) => {
      const grading = await startTraced();
      scriptExecs({ stdout, exitCode: 0 });

      await expect(grading.saveActivityLog(destination)).resolves.toEqual({
        status: ActivityStatusEnum.FAILED,
        bytes: 0,
      });
      // Nothing is copied when the log's size isn't known
      expect(h.container.exec).toHaveBeenCalledTimes(1);
    },
  );

  it('is FAILED when gzip fails, reporting what was written', async () => {
    const grading = await startTraced();
    scriptExecs(
      { stdout: '100\n', exitCode: 0 },
      { stdout: 'part', stderr: 'gzip: read error', exitCode: 1 },
    );

    await expect(grading.saveActivityLog(destination)).resolves.toEqual({
      status: ActivityStatusEnum.FAILED,
      bytes: 4,
    });
    // The partial file is left for the caller to delete
    await expect(fsp.readFile(destination, 'utf8')).resolves.toBe('part');
  });

  it('is TRUNCATED when the raw log filled its folder', async () => {
    const grading = await startTraced();
    scriptExecs(
      { stdout: `${FULL_LOG_BYTES}\n`, exitCode: 0 },
      { stdout: 'gz', exitCode: 0 },
    );

    await expect(grading.saveActivityLog(destination)).resolves.toEqual({
      status: ActivityStatusEnum.TRUNCATED,
      bytes: 2,
    });
  });

  it('is RECORDED for a raw log just under the full mark', async () => {
    const grading = await startTraced();
    scriptExecs(
      { stdout: `${FULL_LOG_BYTES - 1}\n`, exitCode: 0 },
      { stdout: 'gz', exitCode: 0 },
    );

    await expect(grading.saveActivityLog(destination)).resolves.toMatchObject({
      status: ActivityStatusEnum.RECORDED,
    });
  });

  it('keeps a saved log of exactly the cap as RECORDED', async () => {
    const grading = await startTraced();
    scriptExecs(
      { stdout: '100\n', exitCode: 0 },
      {
        stdout: Buffer.alloc(MAX_SAVED_ACTIVITY_LOG_BYTES, 1),
        exitCode: 0,
      },
    );

    await expect(grading.saveActivityLog(destination)).resolves.toEqual({
      status: ActivityStatusEnum.RECORDED,
      bytes: MAX_SAVED_ACTIVITY_LOG_BYTES,
    });
  });

  it('stops at 20 MB on disk and calls the log TRUNCATED', async () => {
    const grading = await startTraced();
    scriptExecs(
      { stdout: '100\n', exitCode: 0 },
      {
        stdout: Buffer.alloc(MAX_SAVED_ACTIVITY_LOG_BYTES + 10, 1),
        exitCode: 0,
      },
    );

    const saved = await grading.saveActivityLog(destination);

    expect(saved).toEqual({
      status: ActivityStatusEnum.TRUNCATED,
      bytes: MAX_SAVED_ACTIVITY_LOG_BYTES,
    });
    const stat = await fsp.stat(destination);
    expect(stat.size).toBe(MAX_SAVED_ACTIVITY_LOG_BYTES);
  });

  it('drops chunks that arrive once the file is full', async () => {
    const grading = await startTraced();
    scriptExecs(
      { stdout: '100\n', exitCode: 0 },
      {
        stdout: [
          Buffer.alloc(MAX_SAVED_ACTIVITY_LOG_BYTES, 1),
          Buffer.from('more'),
          Buffer.from('still more'),
        ],
        exitCode: 0,
      },
    );

    const saved = await grading.saveActivityLog(destination);

    expect(saved).toEqual({
      status: ActivityStatusEnum.TRUNCATED,
      bytes: MAX_SAVED_ACTIVITY_LOG_BYTES,
    });
    const stat = await fsp.stat(destination);
    expect(stat.size).toBe(MAX_SAVED_ACTIVITY_LOG_BYTES);
  });

  it('is FAILED when the gzip exec times out and the container is killed', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const grading = await startTraced();
    scriptExecs(
      { stdout: '100\n', exitCode: 0 },
      { stdout: 'partial', ending: 'never', endOnKill: true },
    );

    const pending = grading.saveActivityLog(destination);
    await vi.advanceTimersByTimeAsync(120_000);
    const saved = await pending;

    expect(saved.status).toBe(ActivityStatusEnum.FAILED);
    expect(h.container.kill).toHaveBeenCalledTimes(1);
  });
});

describe('GradingContainer.readFile', () => {
  it('reads a file that fits within the cap', async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({ stdout: '{"score":10}', exitCode: 0 });

    const file = await grading.readFile('out/out.json', 1024);

    expect(execOptions().Cmd).toEqual([
      'head',
      '-c',
      '1025',
      '/workspace/out/out.json',
    ]);
    expect(file).toEqual({
      content: Buffer.from('{"score":10}'),
      truncated: false,
    });
  });

  it('is not truncated when the file is exactly the cap', async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({ stdout: '0123456789', exitCode: 0 });

    const file = await grading.readFile('out/out.json', 10);

    expect(file).toEqual({
      content: Buffer.from('0123456789'),
      truncated: false,
    });
  });

  it('cuts a file over the cap and flags it truncated', async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    // head -c 11 hands back one byte past the cap
    scriptExecs({ stdout: '0123456789A', exitCode: 0 });

    const file = await grading.readFile('out/out.json', 10);

    expect(file).toEqual({
      content: Buffer.from('0123456789'),
      truncated: true,
    });
  });

  it('keeps an empty file as empty content', async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({ exitCode: 0 });

    const file = await grading.readFile('out/report.html', 10);

    expect(file).toEqual({ content: Buffer.alloc(0), truncated: false });
  });

  it('returns null when the file cannot be read', async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({
      stderr: "head: cannot open '/workspace/out/out.json'",
      exitCode: 1,
    });

    await expect(grading.readFile('out/out.json', 10)).resolves.toBeNull();
  });

  it('returns null when the read times out and the container is killed', async () => {
    vi.useFakeTimers();
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({ ending: 'never', endOnKill: true, stdout: 'partial' });

    const pending = grading.readFile('out/out.json', 10);
    await vi.advanceTimersByTimeAsync(30_000);

    await expect(pending).resolves.toBeNull();
    expect(h.container.kill).toHaveBeenCalledTimes(1);
  });

  it('refuses a path outside the workspace', async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());

    await expect(grading.readFile('../etc/passwd', 10)).rejects.toThrow(
      'Config path "../etc/passwd" is outside the workspace',
    );
    expect(h.container.exec).not.toHaveBeenCalled();
  });
});

describe('GradingContainer.remove', () => {
  it('force-removes the container', async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());

    await grading.remove();

    expect(h.container.remove).toHaveBeenCalledWith({ force: true });
    expect(loggerError).not.toHaveBeenCalled();
  });

  it('logs instead of throwing when removal fails', async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    const removeError = new Error('no such container');
    h.container.remove.mockRejectedValue(removeError);

    await expect(grading.remove()).resolves.toBeUndefined();
    expect(loggerError).toHaveBeenCalledWith(
      'Failed to remove grading container',
      removeError.stack,
    );
  });
});

describe('removeStoppedContainers', () => {
  const now = Date.parse('2026-12-27T12:00:00Z');
  const minutesAgo = (n: number) => now - n * 60_000;
  const container = (finishedAt: string) => ({
    inspect: () => Promise.resolve({ State: { FinishedAt: finishedAt } }),
    remove: vi
      .fn<(options: { force: boolean }) => Promise<void>>()
      .mockResolvedValue(undefined),
  });
  const setUp = (
    containers: Record<string, ReturnType<typeof container>>,
    created = minutesAgo(60),
  ) => {
    h.docker.listContainers.mockResolvedValue(
      Object.keys(containers).map((Id) => ({ Id, Created: created / 1000 })),
    );
    h.docker.getContainer.mockImplementation((id: string) => containers[id]);
  };

  it('removes only containers that stopped a while ago', async () => {
    const old = container(new Date(minutesAgo(11)).toISOString());
    const recent = container(new Date(minutesAgo(1)).toISOString());
    const neverStarted = container('0001-01-01T00:00:00Z');
    setUp({ old, recent, neverStarted });

    await expect(removeStoppedContainers(now)).resolves.toBe(2);
    expect(old.remove).toHaveBeenCalledWith({ force: true });
    expect(neverStarted.remove).toHaveBeenCalled();
    expect(recent.remove).not.toHaveBeenCalled();
    expect(h.docker.listContainers).toHaveBeenCalledWith({
      all: true,
      filters: {
        label: [GRADING_CONTAINER_LABEL],
        status: ['created', 'exited', 'dead'],
      },
    });
  });

  it('leaves a container that is only just being started', async () => {
    const starting = container('0001-01-01T00:00:00Z');
    setUp({ starting }, minutesAgo(1));

    await expect(removeStoppedContainers(now)).resolves.toBe(0);
    expect(starting.remove).not.toHaveBeenCalled();
  });

  it('says nothing about a container that went away meanwhile', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockReturnValue(undefined);
    const gone = container(new Date(minutesAgo(30)).toISOString());
    gone.remove.mockRejectedValue(
      Object.assign(new Error('no such container'), { statusCode: 404 }),
    );
    setUp({ gone });

    await expect(removeStoppedContainers(now)).resolves.toBe(0);
    expect(warn).not.toHaveBeenCalled();
  });

  it('goes on to the others when one cannot be removed', async () => {
    const stuck = container(new Date(minutesAgo(30)).toISOString());
    stuck.remove.mockRejectedValue(new Error('did not receive an exit event'));
    const other = container(new Date(minutesAgo(30)).toISOString());
    setUp({ stuck, other });

    await expect(removeStoppedContainers(now)).resolves.toBe(1);
    expect(other.remove).toHaveBeenCalled();
  });
});

describe('warmGraderImages', () => {
  it('makes sure every approved image is built', async () => {
    await warmGraderImages();
    expect(ensurePlatformImage).toHaveBeenCalledWith(
      h.docker,
      platformImageFor('node:20-bullseye'),
    );
  });

  it('passes on a build failure for the caller to log', async () => {
    ensurePlatformImage.mockRejectedValue(new Error('no network'));
    await expect(warmGraderImages()).rejects.toThrow('no network');
  });

  it('still builds the other images when one fails', async () => {
    ensurePlatformImage.mockRejectedValueOnce(new Error('no network'));
    await expect(warmGraderImages()).rejects.toThrow('no network');
    expect(ensurePlatformImage).toHaveBeenCalledWith(
      h.docker,
      platformImageFor('ubuntu:24.04'),
    );
  });
});
