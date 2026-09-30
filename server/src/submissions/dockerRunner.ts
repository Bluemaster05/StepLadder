import Docker from 'dockerode';
import * as os from 'os';
import { Writable } from 'stream';
import type { ResolvedGraderConfig } from '../grader-configs/graderConfigStore';
import { NetworkAccessEnum } from '../grader-configs/enums/networkAccess.enum';
import { APPROVED_GRADER_IMAGES } from '../grader-configs/graderConfigDefaults';
import {
  CONTAINER_WORKSPACE,
  containerWorkspacePath,
} from './prepareWorkspace';
import { GradingError } from './gradingError';

const isWindows = os.platform() === 'win32';

const docker = isWindows
  ? new Docker()
  : new Docker({ socketPath: '/var/run/docker.sock' });

// Keep at most this much of each of stdout and stderr per run
const MAX_STREAM_BYTES = 256 * 1024;
// After the container stops, wait this long for its last log lines to arrive
const LOG_DRAIN_MS = 2000;

/** Collects a stream's output, keeping only the first MAX_STREAM_BYTES. */
class CappedOutput extends Writable {
  private readonly chunks: Buffer[] = [];
  private size = 0;
  truncated = false;

  _write(
    chunk: Buffer,
    _encoding: BufferEncoding,
    callback: (error?: Error | null) => void,
  ) {
    const room = MAX_STREAM_BYTES - this.size;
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

  text(): string {
    return Buffer.concat(this.chunks).toString('utf8');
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

/** Run the grader in a throwaway container set up as the step's grader config says. */
export async function runContainer(
  jobDir: string,
  config: ResolvedGraderConfig,
): Promise<ContainerResult> {
  // Configs are checked when saved, but the approved list can shrink afterwards
  if (!APPROVED_GRADER_IMAGES.some((image) => image === config.image)) {
    throw new GradingError(
      `The grader image "${config.image}" is no longer approved; pick another image in the step's grader config`,
    );
  }
  await ensureImage(config.image);

  const container = await docker.createContainer({
    Image: config.image,

    Cmd: ['bash', '-c', config.command],

    WorkingDir: containerWorkspacePath(config.workingDir),

    HostConfig: {
      Binds: [`${jobDir}:${CONTAINER_WORKSPACE}`],

      NetworkMode: NETWORK_MODES[config.networkAccess],

      Memory: config.memoryMb * 1024 * 1024,
      CpuShares: 512,
      PidsLimit: 128,

      // Removed manually below; AutoRemove can delete a fast-exiting
      // container before wait() attaches, causing a 404.
      AutoRemove: false,

      SecurityOpt: ['no-new-privileges'],
    },
  });

  let timeoutHandle: NodeJS.Timeout | undefined;
  const stdout = new CappedOutput();
  const stderr = new CappedOutput();

  try {
    await container.start();

    const logStream = await container.logs({
      follow: true,
      stdout: true,
      stderr: true,
    });
    const logsDone = new Promise<void>((resolve) => {
      logStream.on('end', resolve);
      logStream.on('close', resolve);
      logStream.on('error', (err) => {
        console.error('Log stream error:', err);
        resolve();
      });
    });
    // Without a TTY, Docker multiplexes stdout and stderr into one framed stream
    docker.modem.demuxStream(logStream, stdout, stderr);

    const waitResult = await Promise.race([
      container.wait() as Promise<{ StatusCode: number }>,
      new Promise<null>((resolve) => {
        timeoutHandle = setTimeout(
          () => resolve(null),
          config.timeoutSeconds * 1000,
        );
      }),
    ]);
    const timedOut = waitResult === null;
    if (timedOut) {
      await container.kill().catch(() => {});
    }

    // The log stream ends once the container stops; don't lose the last lines
    await Promise.race([
      logsDone,
      new Promise<void>((resolve) => setTimeout(resolve, LOG_DRAIN_MS)),
    ]);

    return {
      exitCode: waitResult?.StatusCode ?? null,
      timedOut,
      stdout: stdout.text(),
      stderr: stderr.text(),
      stdoutTruncated: stdout.truncated,
      stderrTruncated: stderr.truncated,
    };
  } finally {
    clearTimeout(timeoutHandle);
    await container.remove({ force: true }).catch((err) => {
      console.error('Failed to remove grading container:', err);
    });
  }
}
