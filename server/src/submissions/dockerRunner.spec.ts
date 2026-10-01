import { EventEmitter } from 'events';
import type { Writable } from 'stream';
import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  vi,
  type MockInstance,
} from 'vitest';
import type { ResolvedGraderConfig } from '../grader-configs/graderConfigStore';
import { NetworkAccessEnum } from '../grader-configs/enums/networkAccess.enum';
import { GradingError } from './gradingError';

type LogEnding = 'end' | 'close' | 'error' | 'never';

/** A scriptable stand-in for the dockerode client and its one container. */
const h = vi.hoisted(() => {
  const state = {
    ctorArgs: [] as unknown[][],
    stdoutChunks: [] as Buffer[],
    stderrChunks: [] as Buffer[],
    logEnding: 'end' as 'end' | 'close' | 'error' | 'never',
    logStream: undefined as unknown,
  };
  const container = {
    start: vi.fn(),
    logs: vi.fn(),
    wait: vi.fn(),
    kill: vi.fn(),
    remove: vi.fn(),
  };
  const image = { inspect: vi.fn() };
  const docker = {
    getImage: vi.fn(() => image),
    pull: vi.fn(),
    createContainer: vi.fn(),
    modem: {
      followProgress: vi.fn(),
      demuxStream: vi.fn(),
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

import { runContainer } from './dockerRunner';

const MAX_STREAM_BYTES = 256 * 1024;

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

function statusError(statusCode: unknown, message = 'docker error') {
  return Object.assign(new Error(message), { statusCode });
}

type DoneCallback = (err: Error | null) => void;

describe('runContainer', () => {
  let consoleError: MockInstance<typeof console.error>;

  beforeEach(() => {
    vi.clearAllMocks();
    h.state.stdoutChunks = [];
    h.state.stderrChunks = [];
    h.state.logEnding = 'end';

    h.image.inspect.mockResolvedValue({ Id: 'sha256:abc' });
    h.docker.pull.mockResolvedValue('pull-stream');
    h.docker.modem.followProgress.mockImplementation(
      (_stream: unknown, done: DoneCallback) => done(null),
    );
    h.docker.createContainer.mockResolvedValue(h.container);
    h.container.start.mockResolvedValue(undefined);
    h.container.logs.mockImplementation(async () => {
      const stream = new EventEmitter();
      h.state.logStream = stream;
      return stream;
    });
    h.docker.modem.demuxStream.mockImplementation(
      (stream: EventEmitter, stdout: Writable, stderr: Writable) => {
        for (const chunk of h.state.stdoutChunks) stdout.write(chunk);
        for (const chunk of h.state.stderrChunks) stderr.write(chunk);
        const ending: LogEnding = h.state.logEnding;
        if (ending === 'error') {
          stream.emit('error', new Error('log stream broke'));
        } else if (ending !== 'never') {
          stream.emit(ending);
        }
      },
    );
    h.container.wait.mockResolvedValue({ StatusCode: 0 });
    h.container.kill.mockResolvedValue(undefined);
    h.container.remove.mockResolvedValue(undefined);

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

  describe('image checks', () => {
    it('rejects an image that is not approved without touching Docker', async () => {
      const promise = runContainer(
        '/jobs/1',
        makeConfig({ image: 'evil:latest' }),
      );
      await expect(promise).rejects.toBeInstanceOf(GradingError);
      await expect(promise).rejects.toThrow(
        'The grader image "evil:latest" is no longer approved',
      );
      expect(h.docker.getImage).not.toHaveBeenCalled();
      expect(h.docker.createContainer).not.toHaveBeenCalled();
    });

    it('does not pull an image that is already present', async () => {
      await runContainer('/jobs/1', makeConfig());
      expect(h.docker.getImage).toHaveBeenCalledWith('node:20-bullseye');
      expect(h.image.inspect).toHaveBeenCalledTimes(1);
      expect(h.docker.pull).not.toHaveBeenCalled();
    });

    it('pulls a missing image (404) and waits for the pull to finish', async () => {
      h.image.inspect.mockRejectedValue(statusError(404, 'no such image'));
      let pullFinished = false;
      h.docker.modem.followProgress.mockImplementation(
        (_stream: unknown, done: DoneCallback) => {
          setTimeout(() => {
            pullFinished = true;
            done(null);
          }, 0);
        },
      );
      let createdAfterPull: boolean | undefined;
      h.docker.createContainer.mockImplementation(async () => {
        createdAfterPull = pullFinished;
        return h.container;
      });

      await runContainer('/jobs/1', makeConfig());

      expect(h.docker.pull).toHaveBeenCalledWith('node:20-bullseye');
      expect(h.docker.modem.followProgress).toHaveBeenCalledWith(
        'pull-stream',
        expect.any(Function),
      );
      expect(createdAfterPull).toBe(true);
    });

    it('fails when the pull stream reports an error', async () => {
      h.image.inspect.mockRejectedValue(statusError(404));
      const pullErr = new Error('manifest unknown');
      h.docker.modem.followProgress.mockImplementation(
        (_stream: unknown, done: DoneCallback) => done(pullErr),
      );
      await expect(runContainer('/jobs/1', makeConfig())).rejects.toBe(pullErr);
      expect(h.docker.createContainer).not.toHaveBeenCalled();
    });

    it('fails when starting the pull fails', async () => {
      h.image.inspect.mockRejectedValue(statusError(404));
      const pullErr = statusError(500, 'registry down');
      h.docker.pull.mockRejectedValue(pullErr);
      await expect(runContainer('/jobs/1', makeConfig())).rejects.toBe(pullErr);
    });

    it.each([
      ['a non-404 status code', statusError(500, 'daemon error')],
      ['a string status code', statusError('404')],
      ['no status code', new Error('connect ENOENT /var/run/docker.sock')],
      ['a non-object error', 'socket hang up'],
      ['null', null],
    ])(
      'rethrows an inspect error with %s instead of pulling',
      async (_label, err) => {
        h.image.inspect.mockRejectedValue(err);
        await expect(runContainer('/jobs/1', makeConfig())).rejects.toBe(err);
        expect(h.docker.pull).not.toHaveBeenCalled();
        expect(h.docker.createContainer).not.toHaveBeenCalled();
      },
    );
  });

  describe('container options', () => {
    it('passes the command, workspace mount and resource caps through', async () => {
      await runContainer(
        '/tmp/submission-7',
        makeConfig({
          command: 'npm test',
          workingDir: 'teachers',
          memoryMb: 1024,
        }),
      );

      expect(h.docker.createContainer).toHaveBeenCalledWith({
        Image: 'node:20-bullseye',
        Cmd: ['bash', '-c', 'npm test'],
        WorkingDir: '/workspace/teachers',
        HostConfig: {
          Binds: ['/tmp/submission-7:/workspace'],
          NetworkMode: 'none',
          Memory: 1024 * 1024 * 1024,
          CpuShares: 512,
          PidsLimit: 128,
          AutoRemove: false,
          SecurityOpt: ['no-new-privileges'],
        },
      });
    });

    it('runs from the workspace root when workingDir is "."', async () => {
      await runContainer('/jobs/1', makeConfig({ workingDir: '.' }));
      expect(h.docker.createContainer).toHaveBeenCalledWith(
        expect.objectContaining({ WorkingDir: '/workspace' }),
      );
    });

    it.each([
      [NetworkAccessEnum.NONE, 'none'],
      [NetworkAccessEnum.FULL, 'bridge'],
    ])('maps network access %s to NetworkMode %s', async (access, mode) => {
      await runContainer('/jobs/1', makeConfig({ networkAccess: access }));
      expect(h.docker.createContainer).toHaveBeenCalledWith(
        expect.objectContaining({
          HostConfig: expect.objectContaining({ NetworkMode: mode }),
        }),
      );
    });

    it('follows both stdout and stderr in the logs', async () => {
      await runContainer('/jobs/1', makeConfig());
      expect(h.container.logs).toHaveBeenCalledWith({
        follow: true,
        stdout: true,
        stderr: true,
      });
      expect(h.docker.modem.demuxStream).toHaveBeenCalledWith(
        h.state.logStream,
        expect.anything(),
        expect.anything(),
      );
    });

    it('has nothing to remove when createContainer fails', async () => {
      const err = statusError(409, 'conflict');
      h.docker.createContainer.mockRejectedValue(err);
      await expect(runContainer('/jobs/1', makeConfig())).rejects.toBe(err);
      expect(h.container.remove).not.toHaveBeenCalled();
    });
  });

  describe('results', () => {
    it('returns exit code and output of a successful run, then removes the container', async () => {
      h.state.stdoutChunks = [Buffer.from('hello '), Buffer.from('world')];
      h.state.stderrChunks = [Buffer.from('warn')];

      const result = await runContainer('/jobs/1', makeConfig());

      expect(result).toEqual({
        exitCode: 0,
        timedOut: false,
        stdout: 'hello world',
        stderr: 'warn',
        stdoutTruncated: false,
        stderrTruncated: false,
      });
      expect(h.container.start).toHaveBeenCalledTimes(1);
      expect(h.container.kill).not.toHaveBeenCalled();
      expect(h.container.remove).toHaveBeenCalledWith({ force: true });
    });

    it('returns a non-zero exit code without throwing', async () => {
      h.container.wait.mockResolvedValue({ StatusCode: 3 });
      h.state.stderrChunks = [Buffer.from('test failed')];

      const result = await runContainer('/jobs/1', makeConfig());

      expect(result.exitCode).toBe(3);
      expect(result.timedOut).toBe(false);
      expect(result.stderr).toBe('test failed');
      expect(h.container.remove).toHaveBeenCalledWith({ force: true });
    });

    it.each(['close', 'error'] as const)(
      'finishes once the log stream emits %s',
      async (ending) => {
        h.state.logEnding = ending;
        h.state.stdoutChunks = [Buffer.from('out')];
        const result = await runContainer('/jobs/1', makeConfig());
        expect(result.stdout).toBe('out');
        if (ending === 'error') {
          expect(consoleError).toHaveBeenCalledWith(
            'Log stream error:',
            expect.any(Error),
          );
        }
      },
    );

    it('stops waiting for logs after the drain period if the stream never ends', async () => {
      vi.useFakeTimers();
      h.state.logEnding = 'never';
      h.state.stdoutChunks = [Buffer.from('partial')];

      let settled = false;
      const promise = runContainer('/jobs/1', makeConfig()).finally(() => {
        settled = true;
      });

      await vi.advanceTimersByTimeAsync(1999);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);

      const result = await promise;
      expect(result.stdout).toBe('partial');
      expect(result.exitCode).toBe(0);
      expect(h.container.remove).toHaveBeenCalledTimes(1);
    });
  });

  describe('timeouts', () => {
    it('kills the container and reports a timeout when it runs too long', async () => {
      vi.useFakeTimers();
      h.container.wait.mockReturnValue(new Promise(() => {}));
      h.state.logEnding = 'never';
      h.state.stdoutChunks = [Buffer.from('still running')];

      const promise = runContainer(
        '/jobs/1',
        makeConfig({ timeoutSeconds: 5 }),
      );

      await vi.advanceTimersByTimeAsync(4999);
      expect(h.container.kill).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(h.container.kill).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(2000);

      const result = await promise;
      expect(result).toEqual({
        exitCode: null,
        timedOut: true,
        stdout: 'still running',
        stderr: '',
        stdoutTruncated: false,
        stderrTruncated: false,
      });
      expect(h.container.remove).toHaveBeenCalledWith({ force: true });
    });

    it('ignores a failure to kill a timed-out container', async () => {
      vi.useFakeTimers();
      h.container.wait.mockReturnValue(new Promise(() => {}));
      h.container.kill.mockRejectedValue(statusError(409, 'not running'));

      const promise = runContainer(
        '/jobs/1',
        makeConfig({ timeoutSeconds: 1 }),
      );
      await vi.advanceTimersByTimeAsync(1000);

      const result = await promise;
      expect(result.timedOut).toBe(true);
      expect(result.exitCode).toBeNull();
      expect(h.container.remove).toHaveBeenCalledTimes(1);
    });

    it('clears the timeout once the container exits in time', async () => {
      vi.useFakeTimers();
      await runContainer('/jobs/1', makeConfig({ timeoutSeconds: 60 }));
      // Only the already-resolved log-drain timer may be left
      await vi.advanceTimersByTimeAsync(2000);
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  describe('output cap', () => {
    it('truncates one oversized chunk to the cap', async () => {
      h.state.stdoutChunks = [Buffer.alloc(MAX_STREAM_BYTES + 10, 'a')];
      const result = await runContainer('/jobs/1', makeConfig());
      expect(result.stdout).toHaveLength(MAX_STREAM_BYTES);
      expect(result.stdoutTruncated).toBe(true);
      expect(result.stderrTruncated).toBe(false);
    });

    it('keeps exactly the cap without marking it truncated', async () => {
      h.state.stderrChunks = [Buffer.alloc(MAX_STREAM_BYTES, 'e')];
      const result = await runContainer('/jobs/1', makeConfig());
      expect(result.stderr).toHaveLength(MAX_STREAM_BYTES);
      expect(result.stderrTruncated).toBe(false);
    });

    it('fills up to the cap across chunks and drops the rest', async () => {
      h.state.stdoutChunks = [
        Buffer.alloc(MAX_STREAM_BYTES - 3, 'a'),
        Buffer.from('bcdef'),
        Buffer.from('more'),
      ];
      const result = await runContainer('/jobs/1', makeConfig());
      expect(result.stdout).toHaveLength(MAX_STREAM_BYTES);
      expect(result.stdout.endsWith('abcd')).toBe(true);
      expect(result.stdout.includes('more')).toBe(false);
      expect(result.stdoutTruncated).toBe(true);
    });

    it('caps stdout and stderr independently', async () => {
      h.state.stdoutChunks = [Buffer.alloc(MAX_STREAM_BYTES + 1, 'o')];
      h.state.stderrChunks = [Buffer.from('small')];
      const result = await runContainer('/jobs/1', makeConfig());
      expect(result.stdoutTruncated).toBe(true);
      expect(result.stderr).toBe('small');
      expect(result.stderrTruncated).toBe(false);
    });
  });

  describe('cleanup', () => {
    it('removes the container when start fails', async () => {
      const err = statusError(500, 'cannot start');
      h.container.start.mockRejectedValue(err);
      await expect(runContainer('/jobs/1', makeConfig())).rejects.toBe(err);
      expect(h.container.logs).not.toHaveBeenCalled();
      expect(h.container.remove).toHaveBeenCalledWith({ force: true });
    });

    it('removes the container when attaching to logs fails', async () => {
      const err = new Error('logs failed');
      h.container.logs.mockRejectedValue(err);
      await expect(runContainer('/jobs/1', makeConfig())).rejects.toBe(err);
      expect(h.container.remove).toHaveBeenCalledWith({ force: true });
    });

    it('removes the container when wait fails', async () => {
      const err = statusError(404, 'no such container');
      h.container.wait.mockRejectedValue(err);
      await expect(runContainer('/jobs/1', makeConfig())).rejects.toBe(err);
      expect(h.container.remove).toHaveBeenCalledWith({ force: true });
    });

    it('still returns the result when removing the container fails', async () => {
      const err = statusError(500, 'removal failed');
      h.container.remove.mockRejectedValue(err);
      h.state.stdoutChunks = [Buffer.from('ok')];

      const result = await runContainer('/jobs/1', makeConfig());

      expect(result.stdout).toBe('ok');
      expect(consoleError).toHaveBeenCalledWith(
        'Failed to remove grading container:',
        err,
      );
    });

    it('keeps the original error when removal also fails', async () => {
      const startErr = new Error('cannot start');
      h.container.start.mockRejectedValue(startErr);
      h.container.remove.mockRejectedValue(new Error('removal failed'));
      await expect(runContainer('/jobs/1', makeConfig())).rejects.toBe(
        startErr,
      );
    });
  });
});
