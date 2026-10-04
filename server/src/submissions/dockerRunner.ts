import Docker from 'dockerode';
import * as os from 'os';
import { Writable } from 'stream';
import type { ResolvedGraderConfig } from '../grader-configs/graderConfigStore';
import { NetworkAccessEnum } from '../grader-configs/enums/networkAccess.enum';
import { APPROVED_GRADER_IMAGES } from '../grader-configs/graderConfigDefaults';
import {
  CONTAINER_GRADER_ZIP,
  CONTAINER_JOB_INPUT,
  CONTAINER_STUDENT_ZIP,
  CONTAINER_WORKSPACE,
  containerWorkspacePath,
  type JobFiles,
  prepareScriptArgs,
} from './prepareWorkspace';
import { PREPARE_SCRIPT } from './prepareScript';
import { GradingError } from './gradingError';

const isWindows = os.platform() === 'win32';

const docker = isWindows
  ? new Docker()
  : new Docker({ socketPath: '/var/run/docker.sock' });

// Keep at most this much of each of stdout and stderr per run
const MAX_STREAM_BYTES = 256 * 1024;
// After the grader stops, wait this long for its last output to arrive
const LOG_DRAIN_MS = 2000;
// Unpacking the zips gets its own time limit, on top of the grader's
export const PREPARE_TIMEOUT_SECONDS = 120;
// A zip with more entries than this is refused before anything is unpacked
export const MAX_ZIP_ENTRIES = 20_000;
// Extra time before the host gives up on a grader that ignored its own timeout
const TIMEOUT_GRACE_SECONDS = 15;
const BYTES_PER_MB = 1024 * 1024;
// Exit codes from coreutils timeout: timed out, or killed after ignoring the signal
const TIMEOUT_EXIT_CODE = 124;
const KILLED_EXIT_CODE = 137;

/** Collects a stream's output, keeping only the first `limit` bytes. */
export class CappedOutput extends Writable {
  private readonly chunks: Buffer[] = [];
  private size = 0;
  truncated = false;

  constructor(private readonly limit = MAX_STREAM_BYTES) {
    super();
  }

  _write(
    chunk: Buffer,
    _encoding: BufferEncoding,
    callback: (error?: Error | null) => void,
  ) {
    const room = this.limit - this.size;
    if (chunk.length > room) {
      this.truncated = true;
    }
    if (room > 0) {
      const part = chunk.length > room ? chunk.subarray(0, room) : chunk;
      this.chunks.push(part);
      this.size += part.length;
    }
    callback();
  }

  buffer(): Buffer {
    return Buffer.concat(this.chunks);
  }

  text(): string {
    return this.buffer().toString('utf8');
  }
}

export interface ContainerResult {
  // null when the run timed out and the container was killed
  exitCode: number | null;
  timedOut: boolean;
  stdout: string;
  stderr: string;
  stdoutTruncated: boolean;
  stderrTruncated: boolean;
}

export interface ContainerFile {
  content: Buffer;
  truncated: boolean;
}

function getStatusCode(err: unknown): number | undefined {
  if (typeof err === 'object' && err !== null && 'statusCode' in err) {
    const { statusCode } = err;
    return typeof statusCode === 'number' ? statusCode : undefined;
  }
  return undefined;
}

async function ensureImage(imageName: string) {
  try {
    await docker.getImage(imageName).inspect();
    return;
  } catch (err) {
    if (getStatusCode(err) !== 404) {
      throw err;
    }
  }

  // docker.pull resolves once the pull *starts*; wait for the stream to finish
  const stream = await docker.pull(imageName);
  await new Promise<void>((resolve, reject) => {
    docker.modem.followProgress(stream, (err: Error | null) =>
      err ? reject(err) : resolve(),
    );
  });
}

const NETWORK_MODES: Record<NetworkAccessEnum, string> = {
  [NetworkAccessEnum.NONE]: 'none',
  [NetworkAccessEnum.FULL]: 'bridge',
};

interface ExecResult {
  exitCode: number | null;
  // The host gave up waiting and killed the container
  killed: boolean;
}

/**
 * A throwaway container for one grading run, set up as the step's grader config says.
 *
 * Nothing in it can write to the host: the root filesystem is read-only, the job's inputs
 * and zips are mounted read-only, and the only writable places (/workspace and /tmp) are
 * in-memory folders capped at the config's memory limit. The zips are unpacked in there
 * (prepare), the grader runs (run), and the worker reads results back out (readFile).
 */
export class GradingContainer {
  private constructor(
    private readonly container: Docker.Container,
    private readonly files: JobFiles,
    private readonly config: ResolvedGraderConfig,
  ) {}

  static async start(
    files: JobFiles,
    config: ResolvedGraderConfig,
  ): Promise<GradingContainer> {
    // Configs are checked when saved, but the approved list can shrink afterwards
    if (!APPROVED_GRADER_IMAGES.some((image) => image === config.image)) {
      throw new GradingError(
        `The grader image "${config.image}" is no longer approved; pick another image in the step's grader config`,
      );
    }
    await ensureImage(config.image);

    const binds = [
      `${files.jobDir}:${CONTAINER_JOB_INPUT}:ro`,
      `${files.graderZip}:${CONTAINER_GRADER_ZIP}:ro`,
    ];
    if (files.studentZip) {
      binds.push(`${files.studentZip}:${CONTAINER_STUDENT_ZIP}:ro`);
    }
    // In-memory, so it also counts against the memory limit
    const scratch = `rw,exec,nosuid,size=${config.memoryMb}m,mode=1777`;
    // The container only idles; the work happens in execs. It stops on its own if the
    // worker dies before removing it.
    const lifetimeSeconds =
      PREPARE_TIMEOUT_SECONDS +
      config.timeoutSeconds +
      TIMEOUT_GRACE_SECONDS +
      60;

    const container = await docker.createContainer({
      Image: config.image,
      Entrypoint: ['sleep'],
      Cmd: [String(lifetimeSeconds)],
      Env: ['HOME=/tmp'],
      WorkingDir: CONTAINER_WORKSPACE,
      HostConfig: {
        Binds: binds,
        Tmpfs: { [CONTAINER_WORKSPACE]: scratch, '/tmp': scratch },
        ReadonlyRootfs: true,

        NetworkMode: NETWORK_MODES[config.networkAccess],

        Memory: config.memoryMb * BYTES_PER_MB,
        CpuShares: 512,
        PidsLimit: 128,

        // Removed in remove(); AutoRemove could delete it before results are read
        AutoRemove: false,

        SecurityOpt: ['no-new-privileges'],
      },
    });

    const grading = new GradingContainer(container, files, config);
    try {
      await container.start();
    } catch (err) {
      await grading.remove();
      throw err;
    }
    return grading;
  }

  /** Unpack the zips and lay out the workspace. Throws a GradingError the student can read. */
  async prepare(): Promise<void> {
    const args = prepareScriptArgs(
      this.files,
      this.config,
      this.config.memoryMb * BYTES_PER_MB,
      MAX_ZIP_ENTRIES,
    );
    const stderr = new CappedOutput(16 * 1024);
    const { exitCode, killed } = await this.exec(
      ['python3', '-c', PREPARE_SCRIPT, JSON.stringify(args)],
      new CappedOutput(16 * 1024),
      stderr,
      PREPARE_TIMEOUT_SECONDS,
    );
    if (exitCode === 0) {
      return;
    }

    const reason = stderr.text().trim().split('\n').at(-1) ?? '';
    if (killed) {
      throw new GradingError(
        `Unpacking the files took longer than ${PREPARE_TIMEOUT_SECONDS} seconds`,
      );
    }
    if (exitCode === KILLED_EXIT_CODE) {
      throw new GradingError(
        `The files are too large once unzipped (more than ${this.config.memoryMb} MB)`,
      );
    }
    // Exit codes 1 and 2 come with a reason written for the student
    if ((exitCode === 1 || exitCode === 2) && reason) {
      throw new GradingError(reason);
    }
    throw new GradingError(
      `Could not unpack the files (exit code ${exitCode})`,
      { cause: new Error(stderr.text()) },
    );
  }

  /** Run the grader's command, held to the config's time limit. */
  async run(): Promise<ContainerResult> {
    const stdout = new CappedOutput();
    const stderr = new CappedOutput();
    const started = Date.now();
    const { timeoutSeconds } = this.config;

    // timeout signals the command's whole process group, then kills it if it lingers
    const { exitCode, killed } = await this.exec(
      [
        'timeout',
        '--kill-after=5',
        String(timeoutSeconds),
        'bash',
        '-c',
        this.config.command,
      ],
      stdout,
      stderr,
      timeoutSeconds + TIMEOUT_GRACE_SECONDS,
      containerWorkspacePath(this.config.workingDir),
    );

    const ranFullTime = Date.now() - started >= timeoutSeconds * 1000;
    const timedOut =
      killed ||
      exitCode === TIMEOUT_EXIT_CODE ||
      (exitCode === KILLED_EXIT_CODE && ranFullTime);

    return {
      exitCode: timedOut ? null : exitCode,
      timedOut,
      stdout: stdout.text(),
      stderr: stderr.text(),
      stdoutTruncated: stdout.truncated,
      stderrTruncated: stderr.truncated,
    };
  }

  /** Up to `maxBytes` of a workspace file, or null when it doesn't exist. */
  async readFile(
    relative: string,
    maxBytes: number,
  ): Promise<ContainerFile | null> {
    // One byte past the cap, to tell a file that fits from one that doesn't
    const content = new CappedOutput(maxBytes + 1);
    const { exitCode } = await this.exec(
      ['head', '-c', String(maxBytes + 1), containerWorkspacePath(relative)],
      content,
      new CappedOutput(4 * 1024),
      30,
    );
    if (exitCode !== 0) {
      return null;
    }
    const bytes = content.buffer();
    return {
      content: bytes.subarray(0, maxBytes),
      truncated: bytes.length > maxBytes,
    };
  }

  async remove(): Promise<void> {
    await this.container.remove({ force: true }).catch((err: unknown) => {
      console.error('Failed to remove grading container:', err);
    });
  }

  /**
   * Run a command in the container, waiting at most `timeoutSeconds`. If it runs over,
   * the whole container is killed, since an exec can't be stopped on its own.
   */
  private async exec(
    cmd: string[],
    stdout: Writable,
    stderr: Writable,
    timeoutSeconds: number,
    workingDir = CONTAINER_WORKSPACE,
  ): Promise<ExecResult> {
    const exec = await this.container.exec({
      Cmd: cmd,
      AttachStdout: true,
      AttachStderr: true,
      WorkingDir: workingDir,
      Env: ['HOME=/tmp'],
    });
    const stream = await exec.start({ hijack: true, stdin: false });
    const ended = new Promise<void>((resolve) => {
      stream.on('end', resolve);
      stream.on('close', resolve);
      stream.on('error', (err) => {
        console.error('Grading exec stream error:', err);
        resolve();
      });
    });
    // Without a TTY, Docker multiplexes stdout and stderr into one framed stream
    docker.modem.demuxStream(stream, stdout, stderr);

    let timeoutHandle: NodeJS.Timeout | undefined;
    try {
      const finished = await Promise.race([
        ended.then(() => true),
        new Promise<false>((resolve) => {
          timeoutHandle = setTimeout(
            () => resolve(false),
            timeoutSeconds * 1000,
          );
        }),
      ]);
      if (!finished) {
        await this.container.kill().catch(() => {});
        // The stream ends once the container stops; don't lose the last output
        await Promise.race([
          ended,
          new Promise<void>((resolve) => setTimeout(resolve, LOG_DRAIN_MS)),
        ]);
        return { exitCode: null, killed: true };
      }
    } finally {
      clearTimeout(timeoutHandle);
    }

    const { ExitCode } = await exec.inspect();
    return { exitCode: ExitCode ?? null, killed: false };
  }
}
