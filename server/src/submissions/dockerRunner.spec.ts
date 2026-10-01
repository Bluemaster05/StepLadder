import { EventEmitter } from 'events';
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
import { GradingError } from './gradingError';
import { type JobFiles, prepareScriptArgs } from './prepareWorkspace';
import { PREPARE_SCRIPT } from './prepareScript';

type DoneCallback = (err: Error | null) => void;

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
  };
  const image = { inspect: vi.fn<() => Promise<unknown>>() };
  const docker = {
    getImage: vi.fn<(name: string) => typeof image>(() => image),
    pull: vi.fn<(name: string) => Promise<unknown>>(),
    createContainer:
      vi.fn<
        (options: Docker.ContainerCreateOptions) => Promise<typeof container>
      >(),
    modem: {
      followProgress: vi.fn<(stream: unknown, done: DoneCallback) => void>(),
      demuxStream:
        vi.fn<
          (stream: EventEmitter, stdout: Writable, stderr: Writable) => void
        >(),
    },
  };
  return { state, container, image, docker };
});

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
  GradingContainer,
  MAX_ZIP_ENTRIES,
  PREPARE_TIMEOUT_SECONDS,
} from './dockerRunner';

const MAX_STREAM_BYTES = 256 * 1024;
const LOG_DRAIN_MS = 2000;
const TIMEOUT_GRACE_SECONDS = 15;
const MB = 1024 * 1024;

/** What one exec does: the output it writes, how its stream ends, and its exit code. */
interface ExecScript {
  stdout?: string | Buffer;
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
    ...overrides,
  };
}

function makeFiles(overrides: Partial<JobFiles> = {}): JobFiles {
  return {
    jobDir: '/tmp/submission-7',
    graderZip: '/data/grading-files/grader-1.zip',
    studentZip: '/data/submissions/student-7.zip',
    hasTextAnswer: false,
    ...overrides,
  };
}

function statusError(statusCode: unknown, message = 'docker error') {
  return Object.assign(new Error(message), { statusCode });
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

let consoleError: MockInstance<typeof console.error>;

beforeEach(() => {
  vi.clearAllMocks();
  scripts = [];
  streams = [];
  streamScripts.clear();

  h.image.inspect.mockResolvedValue({ Id: 'sha256:abc' });
  h.docker.pull.mockResolvedValue('pull-stream');
  h.docker.modem.followProgress.mockImplementation(
    (_stream: unknown, done: DoneCallback) => done(null),
  );
  h.docker.createContainer.mockResolvedValue(h.container);
  h.container.start.mockResolvedValue(undefined);
  h.container.remove.mockResolvedValue(undefined);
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
      if (script.stdout !== undefined) stdout.write(script.stdout);
      if (script.stderr !== undefined) stderr.write(script.stderr);
      if (script.endAfterMs !== undefined) {
        setTimeout(() => endStream(stream, script), script.endAfterMs);
      } else {
        endStream(stream, script);
      }
    },
  );

  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  consoleError.mockRestore();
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
      Image: 'node:20-bullseye',
      Entrypoint: ['sleep'],
      // prepare time + grader time + grace + a minute
      Cmd: [String(PREPARE_TIMEOUT_SECONDS + 30 + TIMEOUT_GRACE_SECONDS + 60)],
      Env: ['HOME=/tmp'],
      WorkingDir: '/workspace',
      HostConfig: {
        Binds: [
          '/tmp/submission-7:/grading-input:ro',
          '/data/grading-files/grader-1.zip:/grading-files/grader.zip:ro',
          '/data/submissions/student-7.zip:/grading-files/student.zip:ro',
        ],
        Tmpfs: { '/workspace': scratch, '/tmp': scratch },
        ReadonlyRootfs: true,
        NetworkMode: 'none',
        Memory: 512 * MB,
        CpuShares: 512,
        PidsLimit: 128,
        AutoRemove: false,
        SecurityOpt: ['no-new-privileges'],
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
      '/tmp/submission-7:/grading-input:ro',
      '/data/grading-files/grader-1.zip:/grading-files/grader.zip:ro',
    ]);
  });

  it('sizes memory, scratch space and lifetime from the config', async () => {
    await GradingContainer.start(
      makeFiles(),
      makeConfig({ memoryMb: 1024, timeoutSeconds: 200 }),
    );

    const options = createOptions();
    const scratch = 'rw,exec,nosuid,size=1024m,mode=1777';
    expect(options.HostConfig?.Tmpfs).toEqual({
      '/workspace': scratch,
      '/tmp': scratch,
    });
    expect(options.HostConfig?.Memory).toBe(1024 * MB);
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
    expect(h.docker.getImage).not.toHaveBeenCalled();
    expect(h.docker.createContainer).not.toHaveBeenCalled();
  });

  it('uses an image that is already present without pulling it', async () => {
    await GradingContainer.start(makeFiles(), makeConfig());

    expect(h.docker.getImage).toHaveBeenCalledWith('node:20-bullseye');
    expect(h.image.inspect).toHaveBeenCalledTimes(1);
    expect(h.docker.pull).not.toHaveBeenCalled();
  });

  it('pulls a missing image and waits for the pull to finish', async () => {
    h.image.inspect.mockRejectedValue(statusError(404, 'no such image'));
    const order: string[] = [];
    h.docker.modem.followProgress.mockImplementation(
      (stream: unknown, done: DoneCallback) => {
        order.push(`progress:${String(stream)}`);
        done(null);
      },
    );
    h.docker.createContainer.mockImplementation(() => {
      order.push('create');
      return Promise.resolve(h.container);
    });

    await GradingContainer.start(makeFiles(), makeConfig());

    expect(h.docker.pull).toHaveBeenCalledWith('node:20-bullseye');
    expect(order).toEqual(['progress:pull-stream', 'create']);
  });

  it('fails when the pull stream reports an error', async () => {
    h.image.inspect.mockRejectedValue(statusError(404));
    const pullError = new Error('pull failed');
    h.docker.modem.followProgress.mockImplementation(
      (_stream: unknown, done: DoneCallback) => done(pullError),
    );

    await expect(
      GradingContainer.start(makeFiles(), makeConfig()),
    ).rejects.toBe(pullError);
    expect(h.docker.createContainer).not.toHaveBeenCalled();
  });

  it('fails when the pull cannot start', async () => {
    h.image.inspect.mockRejectedValue(statusError(404));
    const pullError = new Error('registry down');
    h.docker.pull.mockRejectedValue(pullError);

    await expect(
      GradingContainer.start(makeFiles(), makeConfig()),
    ).rejects.toBe(pullError);
    expect(h.docker.modem.followProgress).not.toHaveBeenCalled();
  });

  it.each([
    ['a non-404 status', statusError(500, 'daemon broke')],
    ['a non-numeric status', statusError('404', 'odd status')],
    ['no status at all', new Error('socket closed')],
    ['a non-object error', 'plain string failure'],
    ['null', null],
  ])(
    'rethrows an inspect failure with %s instead of pulling',
    async (_label, failure) => {
      h.image.inspect.mockRejectedValue(failure);

      await expect(
        GradingContainer.start(makeFiles(), makeConfig()),
      ).rejects.toBe(failure);
      expect(h.docker.pull).not.toHaveBeenCalled();
      expect(h.docker.createContainer).not.toHaveBeenCalled();
    },
  );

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
    expect(consoleError).toHaveBeenCalledWith(
      'Failed to remove grading container:',
      expect.objectContaining({ message: 'remove failed' }),
    );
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

    expect(consoleError).toHaveBeenCalledWith(
      'Grading exec stream error:',
      expect.objectContaining({ message: 'exec stream broke' }),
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
      '-c',
      PREPARE_SCRIPT,
      JSON.stringify(
        prepareScriptArgs(files, config, 256 * MB, MAX_ZIP_ENTRIES),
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

    const args: unknown = JSON.parse(execOptions().Cmd?.[3] ?? '');
    expect(args).toMatchObject({
      studentZip: null,
      textAnswer: {
        from: '/grading-input/answer.txt',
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
    });
  });

  it('passes a failing exit code through', async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    scriptExecs({ stderr: 'boom', exitCode: 1 });

    const result = await grading.run();

    expect(result.exitCode).toBe(1);
    expect(result.timedOut).toBe(false);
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
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('logs instead of throwing when removal fails', async () => {
    const grading = await GradingContainer.start(makeFiles(), makeConfig());
    const removeError = new Error('no such container');
    h.container.remove.mockRejectedValue(removeError);

    await expect(grading.remove()).resolves.toBeUndefined();
    expect(consoleError).toHaveBeenCalledWith(
      'Failed to remove grading container:',
      removeError,
    );
  });
});
