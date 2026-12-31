import Docker from 'dockerode';
import { Logger } from '@nestjs/common';
import { stackOf } from '../logging/stackOf';
import * as os from 'os';
import * as path from 'path';
import { createWriteStream, promises as fs, type WriteStream } from 'fs';
import { Writable } from 'stream';
import type { ResolvedGraderConfig } from '../grader-configs/graderConfigStore';
import { NetworkAccessEnum } from '../grader-configs/enums/networkAccess.enum';
import {
  APPROVED_GRADER_IMAGES,
  DEFAULT_PLATFORM_LIMITS,
} from '../grader-configs/graderConfigDefaults';
import {
  ensurePlatformImage,
  isApprovedGraderImage,
  platformImageFor,
} from './graderImages';
import {
  CONTAINER_GRADER_ZIP,
  CONTAINER_JOB_INPUT,
  CONTAINER_JOB_INPUT_PARENT,
  CONTAINER_STUDENT_ZIP,
  CONTAINER_STUDENT_FILE,
  CONTAINER_STUDENT_TEXT,
  CONTAINER_WORKSPACE,
  containerWorkspacePath,
  type JobFiles,
  prepareScriptArgs,
  studentPrepareScriptArgs,
  TEXT_ANSWER_FILE_NAME,
} from './prepareWorkspace';
import {
  HELPER_READY_SCRIPT,
  SUBMISSION_HELPER_SCRIPT,
} from './submissionScripts';
import {
  CONTAINER_IMPORTS_DIR,
  CONTAINER_JAVASCRIPT_IMPORT,
  IMPORTS_ENV,
  JAVASCRIPT_IMPORT,
} from './graderTools';
import { PREPARE_SCRIPT } from './prepareScript';
import {
  CHECK_CODE_SCRIPT,
  type CheckCodeResult,
  parseCheckCodeResult,
} from './graderCheckScript';
import { getStorageRoot } from '../common/functions/storagePaths';
import { GRADER_IMAGE_DIR } from '../grader-images/graderImageRecipes';
import { GradingError } from './gradingError';
import {
  DEFAULT_MAX_DOCKER_IMAGE_MB,
  graderDockerDiskLimitMb,
  graderDockerEnabled,
  parseDockerImages,
  SYSBOX_RUNTIME,
} from '../grader-configs/graderDocker';
import {
  ensureDockerImageTarballs,
  removeDockerImageTarball,
  type DockerImageTarball,
} from './dockerImageCache';
import {
  ActivityStatusEnum,
  GRADER_LAUNCHER,
  MAX_SNAPSHOT_ENTRIES,
  parseSnapshot,
  SNAPSHOT_SCRIPT,
  traceSet,
  type WorkspaceSnapshot,
} from './activityLog';

const logger = new Logger('DockerRunner');
const isWindows = os.platform() === 'win32';

const docker = isWindows
  ? new Docker()
  : new Docker({ socketPath: '/var/run/docker.sock' });

/** The Docker client grading uses; image builds share it. */
export function getDocker(): Docker {
  return docker;
}

/** The image a run uses, when it isn't simply the config's platform image. */
export interface RunImage {
  tag: string;
  /** The grader zip is already unpacked (and built) in the image, at GRADER_IMAGE_DIR. */
  graderBaked: boolean;
}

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
// Docker NanoCpus units (1e9 = 1 vCPU; Docker requires >= 0.01 CPU when set)
const NANO_CPUS_PER_CORE = 1_000_000_000;
const MIN_NANO_CPUS = 10_000_000;
// Exit codes from coreutils timeout: timed out, or killed after ignoring the signal
const TIMEOUT_EXIT_CODE = 124;
const KILLED_EXIT_CODE = 137;
/** The grader command runs as this user (node in the Node images), never as root. */
export const GRADER_UID = 1000;
export const GRADER_GID = 1000;

// Runs that allow Docker (see graderDocker.ts): time to start the inner daemon, and to
// load each of the config's images into it. Both on top of the grader's own time limit.
export const DOCKER_START_TIMEOUT_SECONDS = 120;
export const DOCKER_LOAD_TIMEOUT_SECONDS = 300;
// How often a Docker run's disk use is measured (see watchDisk)
export const DOCKER_DISK_CHECK_MS = 5000;
/** On every container started here, to find ones that couldn't be removed at the time. */
export const GRADING_CONTAINER_LABEL = 'stepladder.grading-container';
// How long a stopped container is left for its own run to remove
const STOPPED_CONTAINER_GRACE_MS = 10 * 60_000;
// Where a Docker run can write to disk rather than memory. -x keeps du on each one's own
// filesystem, so the tmpfs folders and read-only mounts aren't counted twice.
const DOCKER_DISK_PATHS = [
  '/',
  // Folders Sysbox keeps on host disk
  '/var/lib/docker',
  '/var/lib/containerd',
  '/var/lib/buildkit',
  '/var/lib/kubelet',
  '/var/lib/k0s',
  '/var/lib/rancher',
];
// Docker runs stop when the host has less disk left than this. What they use is measured
// from inside, where a grader can hide it, and the database needs room to write.
export const MIN_FREE_HOST_DISK_MB = 2048;
// A run whose disk use can't be measured this often in a row is stopped. Each try takes up to
// 30 seconds, so a busy disk has a few minutes to calm down
const MAX_FAILED_DISK_CHECKS = 8;

/**
 * The longest a Docker run spends before its grader starts: starting the daemon, then
 * loading each image (each load has its own limit). Added to the container's lifetime so
 * `sleep` can't run out while a run that keeps to its limits is still going.
 */
export function dockerStartupSeconds(imageCount: number): number {
  return (
    DOCKER_START_TIMEOUT_SECONDS + 15 + DOCKER_LOAD_TIMEOUT_SECONDS * imageCount
  );
}
// dockerd, containerd, shims and whatever the grader starts need far more than 128
const DOCKER_PIDS_LIMIT = 1024;
const DOCKERD_LOG = '/var/log/stepladder-dockerd.log';

// How long a student container's helper gets to start listening
const HELPER_START_SECONDS = 30;
// The folder holding a pair's socket. In the grader container any user can open it; in the
// student container it is inside a folder only root can, like the job folder
export const GRADER_SOCKET_DIR = '/stepladder';
const HELPER_PARENT_DIR = '/stepladder-helper';
const HELPER_SOCKET_DIR = `${HELPER_PARENT_DIR}/socket`;
export const SOCKET_NAME = 'submission.sock';
// Made once the submission is unpacked, so the helper can tell files that have been there
// since. Missing when the grader may have uploaded files
const PREPARED_MARK = `${HELPER_PARENT_DIR}/prepared`;
/** On the PATH in every approved image. */
export const CONTAINER_SUBMISSION_COMMAND = '/usr/local/bin/submission';

// Activity logs are written to a root-only in-memory folder the grader can't touch
const AUDIT_DIR = '/audit';
const AUDIT_LOG = `${AUDIT_DIR}/activity.log`;
export const MAX_ACTIVITY_LOG_MB = 64;
// The gzipped copy kept in storage
export const MAX_SAVED_ACTIVITY_LOG_BYTES = 20 * 1024 * 1024;

/**
 * Runs one of our own Python scripts as root. Isolated (-I) and without site packages (-S),
 * or it would load whatever a student left in the workspace or /tmp under the name of a
 * module it imports, and run that as root.
 */
const pythonScript = (script: string, ...args: string[]) => [
  'python3',
  '-I',
  '-S',
  '-c',
  script,
  ...args,
];

/**
 * Runs a command, then kills everything else the same user has running, and exits with the
 * command's exit code. -1 means every process the user may signal, except the shell itself.
 */
const killingLeftovers = (command: string[]) => [
  'sh',
  '-c',
  '"$@"; code=$?; kill -9 -1 2>/dev/null; exit $code',
  'sh',
  ...command,
];

/** Receives a running command's output, chunk by chunk. */
export type OutputListener = (
  stream: 'stdout' | 'stderr',
  chunk: Buffer,
) => void;

/** Collects a stream's output, keeping only the first `limit` bytes. */
export class CappedOutput extends Writable {
  private readonly chunks: Buffer[] = [];
  private size = 0;
  truncated = false;

  constructor(
    private readonly limit = MAX_STREAM_BYTES,
    /** Sees every chunk as it arrives, before the cap, e.g. to stream it live. */
    private readonly onChunk?: (chunk: Buffer) => void,
  ) {
    super();
  }

  _write(
    chunk: Buffer,
    _encoding: BufferEncoding,
    callback: (error?: Error | null) => void,
  ) {
    this.onChunk?.(chunk);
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
  // The host killed the container, so nothing more can be read from it
  hostKilled: boolean;
}

export interface SavedActivityLog {
  status: ActivityStatusEnum;
  // Bytes written to the destination (gzipped)
  bytes: number;
}

/** Writes a stream to a file, stopping after `limit` bytes. */
class CappedFileOutput extends Writable {
  private size = 0;
  truncated = false;
  // A failed open or write (e.g. a full disk); later writes are dropped
  fileError: Error | null = null;

  constructor(
    private readonly file: WriteStream,
    private readonly limit: number,
  ) {
    super();
    // Without a listener a file error would crash the worker
    file.on('error', (err) => {
      this.fileError ??= err;
    });
  }

  get bytes() {
    return this.size;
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
    if (room <= 0 || this.fileError) {
      callback();
      return;
    }
    const part = chunk.length > room ? chunk.subarray(0, room) : chunk;
    this.size += part.length;
    // Errors are kept in fileError rather than failing the stream feeding this
    this.file.write(part, () => callback());
  }

  _final(callback: (error?: Error | null) => void) {
    if (this.fileError) {
      this.file.destroy();
      callback();
      return;
    }
    // end's callback also runs on an error, so finish whichever comes first, once
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        callback();
      }
    };
    this.file.once('error', finish);
    this.file.end(finish);
  }
}

/** Which half of a GradingPair a container is, and how it reaches the other half. */
export type PairMember =
  | {
      role: 'grader';
      /** The Docker volume holding the pair's socket. */
      socketVolume: string;
      /** The `submission` command, on the host. */
      commandFile: string;
      /** The `submission` import for each language, on the host (see graderTools.ts). */
      importsDir: string;
    }
  | {
      role: 'student';
      socketVolume: string;
      /** Share this container's network, so both have the same localhost. Null for none. */
      networkFrom: string | null;
    };

export interface ContainerOptions {
  /** How long the idle container lives before it stops on its own. */
  lifetimeSeconds?: number;
  /** Docker labels, e.g. to find a playground session's container again. */
  labels?: Record<string, string>;
  /** Without it, the grader and the submission share the one container. */
  pair?: PairMember;
}

/** An interactive shell in the container (see openShell). */
export interface ContainerShell {
  /** Terminal bytes both ways. */
  stream: NodeJS.ReadWriteStream;
  resize(cols: number, rows: number): Promise<void>;
  /** Once it ended: its exit code, or null when that is lost with its container. */
  exitCode(): Promise<number | null>;
}

export interface SavedWorkspaceTar {
  ok: boolean;
  // Bytes written (gzipped)
  bytes: number;
  truncated: boolean;
}

export interface ContainerFile {
  content: Buffer;
  truncated: boolean;
}

/** One command's result, from runCommand. */
export interface CommandResult {
  exitCode: number | null;
  timedOut: boolean;
  durationMs: number;
  stdout: string;
  stdoutTruncated: boolean;
  stderr: string;
  stderrTruncated: boolean;
}

/**
 * Disk left where Docker keeps its data, or on the storage folder's disk if that has less.
 * The worker's own root is on Docker's disk, in a container or not.
 */
async function freeHostDiskMb(): Promise<number> {
  const free = await Promise.all(
    ['/', getStorageRoot()].map(async (folder) => {
      const { bavail, bsize } = await fs.statfs(folder);
      return (bavail * bsize) / BYTES_PER_MB;
    }),
  );
  return Math.min(...free);
}

// Whether the host has the Sysbox runtime; only a positive answer is kept
let sysboxSeen = false;

async function requireSysbox(): Promise<void> {
  if (!graderDockerEnabled()) {
    throw new GradingError(
      'This grader config allows Docker, but Docker in grading runs is turned off on this server',
    );
  }
  if (sysboxSeen) return;
  const info = (await docker.info()) as { Runtimes?: Record<string, unknown> };
  if (!info.Runtimes || !(SYSBOX_RUNTIME in info.Runtimes)) {
    throw new GradingError(
      'This grader config allows Docker, but the grading server is missing Sysbox. Ask a platform admin to install it.',
      {
        cause: new Error(
          `Docker runtime ${SYSBOX_RUNTIME} not found; runtimes: ${Object.keys(info.Runtimes ?? {}).join(', ')}`,
        ),
      },
    );
  }
  sysboxSeen = true;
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
/** Run a command as the grader user, from root, with no supplementary groups. */
export function dropToGraderUser(command: string[]): string[] {
  return [
    GRADER_LAUNCHER,
    `--reuid=${GRADER_UID}`,
    `--regid=${GRADER_GID}`,
    '--clear-groups',
    ...command,
  ];
}

/** A student container's main process: the helper that runs commands for the grader. */
function studentHelperCommand(
  config: ResolvedGraderConfig,
  lifetimeSeconds: number,
) {
  const settings = {
    socketPath: `${HELPER_SOCKET_DIR}/${SOCKET_NAME}`,
    uid: GRADER_UID,
    gid: GRADER_GID,
    defaultDir: containerWorkspacePath(config.studentDir),
    preparedMark: PREPARED_MARK,
    lifetimeSeconds,
  };
  const [entrypoint, ...cmd] = pythonScript(
    SUBMISSION_HELPER_SCRIPT,
    JSON.stringify(settings),
  );
  return { Entrypoint: [entrypoint], Cmd: cmd };
}

export class GradingContainer {
  // Docker runs only (see watchDisk)
  private diskWatch: NodeJS.Timeout | undefined;
  private diskLimitHit: string | null = null;

  private constructor(
    private readonly container: Docker.Container,
    private readonly files: JobFiles,
    private readonly config: ResolvedGraderConfig,
    private readonly graderBaked = false,
    private readonly role: PairMember['role'] | null = null,
  ) {}

  /**
   * `runImage` is a setup or grader image the caller already made sure exists; without
   * it the run uses the config's platform image, built here if missing.
   */
  static async start(
    files: JobFiles,
    config: ResolvedGraderConfig,
    runImage?: RunImage,
    options: ContainerOptions = {},
  ): Promise<GradingContainer> {
    // Configs are checked when saved, but the approved list can shrink afterwards
    if (!isApprovedGraderImage(config.image)) {
      throw new GradingError(
        `The grader image "${config.image}" is no longer approved; pick another image in the step's grader config`,
      );
    }
    let imageTag: string;
    if (runImage) {
      imageTag = runImage.tag;
    } else {
      const image = platformImageFor(config.image);
      await ensurePlatformImage(docker, image);
      imageTag = image.tag;
    }
    const graderBaked = runImage?.graderBaked ?? false;
    const allowDocker = config.allowDocker ?? false;
    let dockerImages: DockerImageTarball[] = [];
    if (allowDocker) {
      await requireSysbox();
      dockerImages = await ensureDockerImageTarballs(
        docker,
        parseDockerImages(config.dockerImages),
        config.maxDockerImageMb ?? DEFAULT_MAX_DOCKER_IMAGE_MB,
      );
    }

    const { pair } = options;
    const isStudent = pair?.role === 'student';
    const binds: string[] = [];
    if (isStudent) {
      if (files.hasTextAnswer) {
        const answer = path.join(files.jobDir, TEXT_ANSWER_FILE_NAME);
        binds.push(`${answer}:${CONTAINER_STUDENT_TEXT}:ro`);
      }
      binds.push(`${pair.socketVolume}:${HELPER_SOCKET_DIR}:nocopy`);
    } else {
      binds.push(`${files.jobDir}:${CONTAINER_JOB_INPUT}:ro`);
      // A grader image already holds the grader, so its zip isn't needed
      if (!graderBaked) {
        binds.push(`${files.graderZip}:${CONTAINER_GRADER_ZIP}:ro`);
      }
    }
    if (pair?.role === 'grader') {
      binds.push(
        `${pair.socketVolume}:${GRADER_SOCKET_DIR}:ro,nocopy`,
        `${pair.commandFile}:${CONTAINER_SUBMISSION_COMMAND}:ro`,
        `${pair.importsDir}:${CONTAINER_IMPORTS_DIR}:ro`,
        `${path.join(pair.importsDir, JAVASCRIPT_IMPORT)}:${CONTAINER_JAVASCRIPT_IMPORT}:ro`,
      );
    }
    if (files.studentZip) {
      binds.push(`${files.studentZip}:${CONTAINER_STUDENT_ZIP}:ro`);
    }
    if (files.studentFile) {
      binds.push(`${files.studentFile.hostPath}:${CONTAINER_STUDENT_FILE}:ro`);
    }
    for (const tarball of dockerImages) {
      binds.push(`${tarball.hostPath}:${tarball.containerPath}:ro`);
    }
    // In-memory, so it also counts against the memory limit
    const scratch = `rw,exec,nosuid,size=${config.memoryMb}m,mode=1777`;
    const tmpfs: Record<string, string> = {
      [CONTAINER_WORKSPACE]: scratch,
      '/tmp': scratch,
      [isStudent ? HELPER_PARENT_DIR : CONTAINER_JOB_INPUT_PARENT]:
        'rw,noexec,nosuid,size=64k,mode=0700',
    };
    // Only root's platform steps hold these; the grader runs as uid 1000 with none.
    // CHOWN hands the workspace to the grader; DAC_OVERRIDE lets root still read results
    // and list the workspace after the grader locks files with chmod. Root strace (traced
    // runs only) also needs the rest to start and follow the grader as another user.
    const capabilities = ['CHOWN', 'DAC_OVERRIDE'];
    if (isStudent) {
      // The helper starts each command as the student user, and stops it
      capabilities.push('SETUID', 'SETGID', 'KILL');
    } else if (config.recordActivity) {
      tmpfs[AUDIT_DIR] =
        `rw,noexec,nosuid,size=${MAX_ACTIVITY_LOG_MB}m,mode=0700`;
      capabilities.push('SETUID', 'SETGID', 'SYS_PTRACE');
    }
    // The container only idles; the work happens in execs. It stops on its own if the
    // worker dies before removing it. Docker's startup comes on top of a session's own
    // lifetime too, since it happens before the session can be used.
    const lifetimeSeconds =
      (options.lifetimeSeconds ??
        PREPARE_TIMEOUT_SECONDS +
          config.timeoutSeconds +
          TIMEOUT_GRACE_SECONDS +
          60) + (allowDocker ? dockerStartupSeconds(dockerImages.length) : 0);

    const memoryBytes = config.memoryMb * BYTES_PER_MB;
    const cpuLimit = config.cpuLimit ?? DEFAULT_PLATFORM_LIMITS.graderCpuLimit;
    const nanoCpus = Math.max(
      MIN_NANO_CPUS,
      Math.round(cpuLimit * NANO_CPUS_PER_CORE),
    );

    const container = await docker.createContainer({
      Image: imageTag,
      ...(isStudent
        ? studentHelperCommand(config, lifetimeSeconds)
        : { Entrypoint: ['sleep'], Cmd: [String(lifetimeSeconds)] }),
      Env: [
        'HOME=/tmp',
        ...(pair?.role === 'grader'
          ? Object.entries(IMPORTS_ENV).map(
              ([name, value]) => `${name}=${value}`,
            )
          : []),
      ],
      WorkingDir: CONTAINER_WORKSPACE,
      Labels: { [GRADING_CONTAINER_LABEL]: 'true', ...options.labels },
      HostConfig: {
        Binds: binds,
        Tmpfs: tmpfs,

        NetworkMode: isStudent
          ? pair.networkFrom
            ? `container:${pair.networkFrom}`
            : 'none'
          : NETWORK_MODES[config.networkAccess],

        Memory: memoryBytes,
        // Disable swap so a memory-leaking submission hits OOM cleanly instead of thrashing host disk
        MemorySwap: memoryBytes,
        NanoCpus: nanoCpus,
        CpuShares: 512,

        // Removed in remove(); AutoRemove could delete it before results are read
        AutoRemove: false,

        ...(allowDocker
          ? {
              // Sysbox runs the container in its own user namespace: its root (which the
              // inner dockerd needs, with full capabilities) is an unprivileged user on
              // the host, and Sysbox gives it a writable /var/lib/docker on host disk.
              // The root filesystem stays writable for dockerd's other state (/run,
              // /etc/docker); an init reaps the daemon's exited children, which sleep
              // wouldn't. Neither is capped by memoryMb, so watchDisk caps their size.
              Runtime: SYSBOX_RUNTIME,
              Init: true,
              ReadonlyRootfs: false,
              PidsLimit: DOCKER_PIDS_LIMIT,
            }
          : {
              // Reaps what the student's programs leave behind; dead processes count
              // against the limit until something does
              ...(isStudent ? { Init: true } : {}),
              ReadonlyRootfs: true,
              PidsLimit: 128,
              SecurityOpt: ['no-new-privileges'],
              CapDrop: ['ALL'],
              CapAdd: capabilities,
            }),
      },
    });

    const grading = new GradingContainer(
      container,
      files,
      config,
      graderBaked,
      pair?.role ?? null,
    );
    try {
      await container.start();
      if (allowDocker) {
        grading.watchDisk(graderDockerDiskLimitMb());
        await grading.startDocker(dockerImages);
      }
    } catch (err) {
      await grading.remove();
      throw err;
    }
    return grading;
  }

  /**
   * Start the container's own Docker daemon, as root, and load the config's images into
   * it. The daemon's socket belongs to the grader's group, so the grader (uid 1000) can
   * use docker without sudo. Throws a GradingError the student can read.
   */
  async startDocker(images: DockerImageTarball[]): Promise<void> {
    const start = [
      'command -v dockerd >/dev/null || { echo "dockerd not found" >&2; exit 3; }',
      `nohup dockerd --group ${GRADER_GID} >${DOCKERD_LOG} 2>&1 </dev/null &`,
      // By the clock, not by tries: on a busy server each try can take seconds, and the
      // daemon's log has to be read before the exec below gives up
      `until=$(($(date +%s) + ${DOCKER_START_TIMEOUT_SECONDS}))`,
      'until timeout 10 docker info >/dev/null 2>&1; do',
      `  if [ "$(date +%s)" -ge "$until" ]; then tail -n 20 ${DOCKERD_LOG} >&2; exit 4; fi`,
      '  sleep 0.5',
      'done',
    ].join('\n');
    const startErr = new CappedOutput(8 * 1024);
    const started = await this.exec(
      ['sh', '-c', start],
      new CappedOutput(4 * 1024),
      startErr,
      DOCKER_START_TIMEOUT_SECONDS + 15,
      '/',
    );
    if (started.exitCode !== 0) {
      throw new GradingError(
        started.exitCode === 3
          ? 'Docker is not installed in this run’s image; save the grader config again to rebuild its setup image'
          : 'The Docker daemon inside the grading container did not start',
        { cause: new Error(startErr.text()) },
      );
    }

    for (const tarball of images) {
      const loadErr = new CappedOutput(8 * 1024);
      const loaded = await this.exec(
        ['docker', 'load', '-q', '-i', tarball.containerPath],
        new CappedOutput(8 * 1024),
        loadErr,
        DOCKER_LOAD_TIMEOUT_SECONDS,
        '/',
      );
      this.throwIfDiskLimitHit();
      if (loaded.exitCode !== 0) {
        // If the container itself was stopped, the file isn't to blame
        if (!loaded.killed && (await this.isRunning())) {
          // Most likely a bad or cut-off tarball: drop it so the next run downloads it
          // again, rather than every run failing on the same file
          await removeDockerImageTarball(tarball.hostPath).catch(
            (err: unknown) =>
              logger.error(
                `Failed to remove Docker image tarball ${tarball.hostPath}`,
                stackOf(err),
              ),
          );
        }
        throw new GradingError(
          loaded.killed
            ? `Loading the Docker image "${tarball.image}" took too long`
            : `The Docker image "${tarball.image}" could not be loaded; the next run downloads it again`,
          { cause: new Error(loadErr.text()) },
        );
      }
    }
  }

  /**
   * Keep a Docker run's disk use under `limitMb`. Its root filesystem and the inner
   * daemon's images and containers live on host disk, which memoryMb doesn't cap and no
   * filesystem quota can portably cap, so this measures them every few seconds and kills
   * the container once they're over, or once the host itself is almost full. The run then
   * fails with a message that says so.
   */
  watchDisk(limitMb: number): void {
    let busy = false;
    let failed = 0;
    const stop = async (reason: string) => {
      this.diskLimitHit = reason;
      this.stopDiskWatch();
      await this.container.kill().catch(() => undefined);
    };
    const check = async () => {
      if (busy || this.diskLimitHit) return;
      busy = true;
      try {
        if ((await freeHostDiskMb()) < MIN_FREE_HOST_DISK_MB) {
          await stop('The grading server is almost out of disk space');
          return;
        }
        const out = new CappedOutput(4 * 1024);
        const { exitCode } = await this.exec(
          ['timeout', '-s', 'KILL', '30', 'du', '-smxc', ...DOCKER_DISK_PATHS],
          out,
          new CappedOutput(4 * 1024),
          60,
          '/',
          'root',
          // A drive too busy to measure in time is no reason to stop the run
          { killOnTimeout: false },
        );
        // du exits 1 for paths it couldn't read (or that don't exist) but still totals
        const total = /^(\d+)\s+total$/m.exec(out.text());
        const measured = (exitCode === 0 || exitCode === 1) && total !== null;
        failed = measured ? 0 : failed + 1;
        if (failed >= MAX_FAILED_DISK_CHECKS) {
          await stop('Disk usage for this run could not be measured');
        } else if (measured && Number(total[1]) > limitMb) {
          await stop(
            `The run used more than ${limitMb} MB of disk (Docker images, containers and files outside /workspace and /tmp)`,
          );
        }
      } catch {
        // The container is gone or busy; the next check (if any) tries again
      } finally {
        busy = false;
      }
    };
    this.diskWatch = setInterval(() => void check(), DOCKER_DISK_CHECK_MS);
    // Never keeps the worker process alive on its own
    this.diskWatch.unref();
  }

  private stopDiskWatch(): void {
    if (this.diskWatch) clearInterval(this.diskWatch);
    this.diskWatch = undefined;
  }

  private throwIfDiskLimitHit(): void {
    if (this.diskLimitHit) {
      throw new GradingError(`${this.diskLimitHit}, so it was stopped`);
    }
  }

  /** Unpack the zips and lay out the workspace. Throws a GradingError the student can read. */
  async prepare(): Promise<void> {
    const limits = [
      this.config.memoryMb * BYTES_PER_MB,
      MAX_ZIP_ENTRIES,
    ] as const;
    const owner = { uid: GRADER_UID, gid: GRADER_GID };
    const shared = this.config.shareSubmission ?? false;
    const args =
      this.role === 'student'
        ? {
            ...studentPrepareScriptArgs(
              this.files,
              this.config,
              ...limits,
              owner,
            ),
            // The grader has a text answer already, so it may fetch it too
            preparedMark:
              shared || this.files.hasTextAnswer ? null : PREPARED_MARK,
          }
        : {
            ...prepareScriptArgs(
              this.files,
              this.config,
              ...limits,
              owner,
              this.graderBaked ? GRADER_IMAGE_DIR : null,
            ),
            studentReadOnly: this.role === 'grader' && shared,
          };
    const stderr = new CappedOutput(16 * 1024);
    const { exitCode, killed } = await this.exec(
      pythonScript(PREPARE_SCRIPT, JSON.stringify(args)),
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

  get id(): string {
    return this.container.id;
  }

  /** Whether the container is still up (it stops when its lifetime runs out or it's killed). */
  async isRunning(): Promise<boolean> {
    try {
      const info = await this.container.inspect();
      return info.State.Running;
    } catch {
      return false;
    }
  }

  /** Student containers only: wait until the helper takes commands. */
  async waitForHelper(): Promise<void> {
    const stderr = new CappedOutput(4 * 1024);
    const { exitCode } = await this.exec(
      pythonScript(
        HELPER_READY_SCRIPT,
        `${HELPER_SOCKET_DIR}/${SOCKET_NAME}`,
        String(HELPER_START_SECONDS),
      ),
      new CappedOutput(4 * 1024),
      stderr,
      HELPER_START_SECONDS + 15,
      '/',
    );
    if (exitCode !== 0) {
      throw new GradingError('The student container failed to start', {
        cause: new Error(stderr.text() || `Exit code ${exitCode}`),
      });
    }
  }

  /**
   * Student containers only: start over, with empty memory folders and nothing running.
   * Emptying the workspace in place isn't enough, since the student's programs could still
   * be changing it while root lays it out again.
   */
  async restart(): Promise<void> {
    await this.container.restart({ t: 0 });
  }

  /** Empty the workspace and lay it out again, as it was before the grader first ran. */
  async resetWorkspace(): Promise<void> {
    // As the grader user: the workspace is sticky and its files are the grader's, which
    // root can't delete without CAP_FOWNER. chmod first undoes any files it locked.
    const stderr = new CappedOutput(4 * 1024);
    const { exitCode } = await this.exec(
      [
        'sh',
        '-c',
        `chmod -R u+rwX ${CONTAINER_WORKSPACE} 2>/dev/null; find ${CONTAINER_WORKSPACE} -mindepth 1 -delete`,
      ],
      new CappedOutput(4 * 1024),
      stderr,
      60,
      '/',
      `${GRADER_UID}:${GRADER_GID}`,
    );
    if (exitCode !== 0) {
      throw new GradingError('Could not empty the workspace', {
        cause: new Error(stderr.text()),
      });
    }
    await this.prepare();
  }

  /**
   * Run one shell command as the grader user (for an agent: command in, output out). The
   * time limit is applied inside the container with `timeout`, so a slow command is killed
   * on its own; the exec's own limit, a little longer, only catches `timeout` failing, and
   * then (like any exec that runs over) the whole container is killed.
   */
  async runCommand(
    command: string,
    timeoutSeconds: number,
    workingDir: string,
    maxOutputBytes: number,
  ): Promise<CommandResult> {
    const stdout = new CappedOutput(maxOutputBytes);
    const stderr = new CappedOutput(maxOutputBytes);
    const started = Date.now();
    const { exitCode, killed } = await this.exec(
      ['timeout', '-s', 'KILL', String(timeoutSeconds), 'sh', '-c', command],
      stdout,
      stderr,
      timeoutSeconds + 15,
      workingDir,
      `${GRADER_UID}:${GRADER_GID}`,
    );
    const durationMs = Date.now() - started;
    return {
      exitCode,
      // timeout's own exit for a killed command is 128 + 9
      timedOut:
        killed || (exitCode === 137 && durationMs >= timeoutSeconds * 1000),
      durationMs,
      stdout: stdout.text(),
      stdoutTruncated: stdout.truncated,
      stderr: stderr.text(),
      stderrTruncated: stderr.truncated,
    };
  }

  /** Delete workspace files if they exist, as the grader user (the workspace is sticky). */
  async removeFiles(relatives: string[]): Promise<void> {
    if (relatives.length === 0) return;
    const stderr = new CappedOutput(4 * 1024);
    const { exitCode } = await this.exec(
      ['rm', '-f', '--', ...relatives.map(containerWorkspacePath)],
      new CappedOutput(4 * 1024),
      stderr,
      30,
      '/',
      `${GRADER_UID}:${GRADER_GID}`,
    );
    if (exitCode !== 0) {
      throw new GradingError('Could not clear the last run’s files', {
        cause: new Error(stderr.text()),
      });
    }
  }

  /**
   * An interactive shell as the grader user (in a student container, the student: they have
   * the same id), in the workspace: bash when the image has it, otherwise sh. The caller owns the stream and should end it when the user leaves.
   */
  async openShell(
    cols: number,
    rows: number,
    workingDir: string = CONTAINER_WORKSPACE,
  ): Promise<ContainerShell> {
    // Names the container, since a session can have terminals in both
    const prompt = `${this.role ?? 'grader'}:\\w\\$ `;
    const exec = await this.container.exec({
      Cmd: [
        '/bin/sh',
        '-c',
        'if command -v bash >/dev/null 2>&1; then exec bash; else exec sh; fi',
      ],
      AttachStdin: true,
      AttachStdout: true,
      AttachStderr: true,
      Tty: true,
      WorkingDir: workingDir,
      Env: [
        'HOME=/tmp',
        'TERM=xterm-256color',
        `PS1=${prompt}`,
        // The image's bashrc sets a PS1 of its own, so bash takes this one again after it
        `PROMPT_COMMAND=PS1='${prompt}'; unset PROMPT_COMMAND`,
      ],
      User: `${GRADER_UID}:${GRADER_GID}`,
    });
    const stream = await exec.start({ hijack: true, stdin: true, Tty: true });
    const resize = async (c: number, r: number) => {
      await exec.resize({ w: c, h: r }).catch(() => undefined);
    };
    await resize(cols, rows);
    const exitCode = async () => {
      try {
        return (await exec.inspect()).ExitCode;
      } catch {
        return null;
      }
    };
    return { stream, resize, exitCode };
  }

  /**
   * Run the grader's command, held to the config's time limit. onOutput sees its output as
   * it arrives.
   *
   * With stopLeftovers, whatever it leaves running is killed as it finishes. A student's
   * program runs as the same user, so one left in the background could rewrite the results.
   * One that does so before the grader exits still can.
   */
  async run(
    onOutput?: OutputListener,
    { stopLeftovers = false } = {},
  ): Promise<ContainerResult> {
    const stdout = new CappedOutput(
      MAX_STREAM_BYTES,
      onOutput && ((chunk) => onOutput('stdout', chunk)),
    );
    const stderr = new CappedOutput(
      MAX_STREAM_BYTES,
      onOutput && ((chunk) => onOutput('stderr', chunk)),
    );
    const started = Date.now();
    const { timeoutSeconds } = this.config;

    // timeout signals the command's whole process group, then kills it if it lingers
    const timed = [
      'timeout',
      '--kill-after=5',
      String(timeoutSeconds),
      'bash',
      '-c',
      this.config.command,
    ];
    const command = stopLeftovers ? killingLeftovers(timed) : timed;
    const traced = this.config.recordActivity;
    const { exitCode, killed } = await this.exec(
      // strace runs as root, following every process the command starts; it exits with
      // the command's exit code. setpriv drops to the grader user rather than strace -u,
      // which strace 6 can't combine with --seccomp-bpf (exec fails with ENOSYS).
      traced
        ? [
            'strace',
            '-f',
            '-tt',
            '-T',
            '--seccomp-bpf',
            '-e',
            `trace=${traceSet(this.config.recordFileOpens)}`,
            '-s',
            '256',
            '-o',
            AUDIT_LOG,
            '--',
            ...dropToGraderUser(command),
          ]
        : command,
      stdout,
      stderr,
      timeoutSeconds + TIMEOUT_GRACE_SECONDS,
      containerWorkspacePath(this.config.workingDir),
      traced ? 'root' : `${GRADER_UID}:${GRADER_GID}`,
    );

    // Killed for filling the disk, not for running too long
    this.throwIfDiskLimitHit();

    // If strace couldn't start, the command never ran: don't blame the grader for it
    if (traced && !killed && exitCode !== 0 && !(await this.hasActivityLog())) {
      throw new GradingError(
        'The activity log could not be started, so the grader did not run',
        { cause: new Error(stderr.text()) },
      );
    }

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
      hostKilled: killed,
    };
  }

  /** Every workspace entry with its size and ctime, or null if it couldn't be listed. */
  async snapshotWorkspace(): Promise<WorkspaceSnapshot | null> {
    const out = new CappedOutput(16 * 1024 * 1024);
    const { exitCode } = await this.exec(
      pythonScript(
        SNAPSHOT_SCRIPT,
        CONTAINER_WORKSPACE,
        String(MAX_SNAPSHOT_ENTRIES),
      ),
      out,
      new CappedOutput(4 * 1024),
      60,
    );
    if (exitCode !== 0 || out.truncated) {
      return null;
    }
    return parseSnapshot(out.text());
  }

  /** Copy the activity log out of the container, gzipped, to `destination` on the host. */
  async saveActivityLog(destination: string): Promise<SavedActivityLog> {
    const size = new CappedOutput(64);
    const stat = await this.exec(
      ['stat', '-c', '%s', AUDIT_LOG],
      size,
      new CappedOutput(4 * 1024),
      30,
    );
    if (stat.exitCode !== 0) {
      return { status: ActivityStatusEnum.FAILED, bytes: 0 };
    }
    const rawBytes = Number(size.text().trim());
    if (size.text().trim() === '' || !Number.isFinite(rawBytes)) {
      return { status: ActivityStatusEnum.FAILED, bytes: 0 };
    }
    // strace stops writing when its folder is full, so a full folder means a cut-off log
    const rawFull = rawBytes >= MAX_ACTIVITY_LOG_MB * 1024 * 1024 - 64 * 1024;

    const saved = new CappedFileOutput(
      createWriteStream(destination),
      MAX_SAVED_ACTIVITY_LOG_BYTES,
    );
    const gzip = await this.exec(
      ['gzip', '-c', AUDIT_LOG],
      saved,
      new CappedOutput(4 * 1024),
      120,
    );
    await new Promise<void>((resolve) => saved.end(() => resolve()));
    if (gzip.exitCode !== 0 || saved.fileError) {
      return { status: ActivityStatusEnum.FAILED, bytes: saved.bytes };
    }
    return {
      status:
        rawFull || saved.truncated
          ? ActivityStatusEnum.TRUNCATED
          : ActivityStatusEnum.RECORDED,
      bytes: saved.bytes,
    };
  }

  /**
   * Copy the whole workspace out as a gzipped tar, cut off at `maxBytes`. A cut-off tar is
   * still readable up to where it stops.
   */
  async saveWorkspaceTar(
    destination: string,
    maxBytes: number,
  ): Promise<SavedWorkspaceTar> {
    const saved = new CappedFileOutput(
      createWriteStream(destination),
      maxBytes,
    );
    const tar = await this.exec(
      ['tar', '-C', CONTAINER_WORKSPACE, '-czf', '-', '.'],
      saved,
      new CappedOutput(4 * 1024),
      120,
    );
    await new Promise<void>((resolve) => saved.end(() => resolve()));
    // GNU tar exits 1 when a file changed while it was read, which is fine here
    const ok = (tar.exitCode === 0 || tar.exitCode === 1) && !saved.fileError;
    return { ok, bytes: saved.bytes, truncated: saved.truncated };
  }

  /**
   * Pairs only: add code to the submission's source files that leaves a file at `marker`
   * when it runs (see graderCheckScript.ts). Before anything has run in the container.
   */
  async addCheckCode(marker: string): Promise<CheckCodeResult> {
    const stdout = new CappedOutput(256 * 1024);
    const stderr = new CappedOutput(8 * 1024);
    const { exitCode } = await this.exec(
      pythonScript(
        CHECK_CODE_SCRIPT,
        containerWorkspacePath(this.config.studentDir),
        marker,
        ...(this.config.allowDocker ? ['docker'] : []),
      ),
      stdout,
      stderr,
      PREPARE_TIMEOUT_SECONDS,
      '/',
    );
    if (exitCode !== 0) {
      throw new Error(`Could not add the check code: ${stderr.text()}`);
    }
    return parseCheckCodeResult(stdout.text());
  }

  /** Whether something is at this path, anywhere in the container. */
  async pathExists(absolute: string): Promise<boolean> {
    const { exitCode } = await this.exec(
      ['test', '-e', absolute],
      new CappedOutput(64),
      new CappedOutput(64),
      30,
      '/',
    );
    return exitCode === 0;
  }

  private async hasActivityLog(): Promise<boolean> {
    const { exitCode } = await this.exec(
      ['test', '-s', AUDIT_LOG],
      new CappedOutput(64),
      new CappedOutput(64),
      30,
    );
    return exitCode === 0;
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

  /** A container Docker can't remove now is left to removeStoppedContainers. */
  async remove(): Promise<void> {
    this.stopDiskWatch();
    await this.container.remove({ force: true }).catch((err: unknown) => {
      logger.error('Failed to remove grading container', stackOf(err));
    });
  }

  /**
   * Run a command in the container, waiting at most `timeoutSeconds`. If it runs over,
   * the whole container is killed, since an exec can't be stopped on its own. With
   * killOnTimeout off it's left running and this only stops waiting for it.
   */
  private async exec(
    cmd: string[],
    stdout: Writable,
    stderr: Writable,
    timeoutSeconds: number,
    workingDir = CONTAINER_WORKSPACE,
    // Platform steps (unpacking, reading results) run as root; the grader doesn't
    user = 'root',
    { killOnTimeout = true } = {},
  ): Promise<ExecResult> {
    const exec = await this.container.exec({
      Cmd: cmd,
      AttachStdout: true,
      AttachStderr: true,
      WorkingDir: workingDir,
      Env: ['HOME=/tmp'],
      User: user,
    });
    const stream = await exec.start({ hijack: true, stdin: false });
    const ended = new Promise<void>((resolve) => {
      stream.on('end', resolve);
      stream.on('close', resolve);
      stream.on('error', (err) => {
        logger.error('Grading exec stream error', stackOf(err));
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
      if (!finished && !killOnTimeout) {
        return { exitCode: null, killed: false };
      }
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

/** Remove every container with this label (e.g. sessions left behind by a crash). */
export async function removeLabeledContainers(
  label: string,
  keep: Set<string> = new Set(),
): Promise<number> {
  const found = await docker.listContainers({
    all: true,
    filters: { label: [label] },
  });
  let removed = 0;
  for (const info of found) {
    if (keep.has(info.Id)) continue;
    await docker
      .getContainer(info.Id)
      .remove({ force: true })
      .then(() => removed++)
      .catch((err: unknown) =>
        logger.error(`Failed to remove container ${info.Id}`, stackOf(err)),
      );
  }
  return removed;
}

function isNotFound(err: unknown): boolean {
  return err instanceof Error && 'statusCode' in err && err.statusCode === 404;
}

/**
 * Remove containers that stopped a while ago but are still there. On a busy server Docker
 * can fail to remove one that's being killed, and a crashed process never gets to; each
 * keeps its files on disk (a Docker run's can be gigabytes) until it's removed.
 */
export async function removeStoppedContainers(
  now = Date.now(),
): Promise<number> {
  const stopped = await docker.listContainers({
    all: true,
    filters: {
      label: [GRADING_CONTAINER_LABEL],
      status: ['created', 'exited', 'dead'],
    },
  });
  let removed = 0;
  for (const { Id, Created } of stopped) {
    const container = docker.getContainer(Id);
    try {
      const { State } = await container.inspect();
      // FinishedAt is year 1 for a container that never started
      const stoppedAt = Math.max(Date.parse(State.FinishedAt), Created * 1000);
      if (now - stoppedAt < STOPPED_CONTAINER_GRACE_MS) continue;
      await container.remove({ force: true });
      removed++;
    } catch (err) {
      // Its own run removed it meanwhile
      if (isNotFound(err)) continue;
      logger.warn(
        `Failed to remove stopped container ${Id}; trying again later: ${stackOf(err)}`,
      );
    }
  }
  return removed;
}

/**
 * Build any missing platform grader images ahead of the first run, so a student's first
 * submission doesn't wait for a build. Runs also build on demand if this hasn't finished.
 * One at a time; an image that fails doesn't stop the rest, and the first failure is
 * passed on for the caller to log once all have been tried.
 */
export async function warmGraderImages(): Promise<void> {
  const failures: unknown[] = [];
  for (const approved of APPROVED_GRADER_IMAGES) {
    try {
      await ensurePlatformImage(docker, platformImageFor(approved));
    } catch (err) {
      failures.push(err);
    }
  }
  if (failures.length > 0) {
    throw failures[0];
  }
}
