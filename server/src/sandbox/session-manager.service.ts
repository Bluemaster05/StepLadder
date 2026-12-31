import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import * as os from 'os';
import * as path from 'path';
import type { WebSocket } from 'ws';
import { promises as fs } from 'fs';
import {
  GradingContainer,
  removeLabeledContainers,
  type CommandResult,
  type ContainerShell,
  type RunImage,
} from '../submissions/dockerRunner';
import {
  CONTAINER_WORKSPACE,
  containerWorkspacePath,
  prepareJobFiles,
  type JobFiles,
} from '../submissions/prepareWorkspace';
import { getJobTempDir } from '../common/functions/storagePaths';
import { cleanupWorkspace } from '../submissions/cleanupWorkspace';
import {
  GradingError,
  toGradingErrorReason,
} from '../submissions/gradingError';
import {
  GradingPair,
  removeUnusedGradingVolumes,
} from '../submissions/gradingPair';
import { runInContainer, type RunOutcome } from '../submissions/runGrader';
import type { ResolvedGraderConfig } from '../grader-configs/graderConfigStore';
import {
  GraderImageBuilder,
  type LayerImages,
  studentImageOf,
} from '../grader-images/graderImageBuilder';
import { GRADER_IMAGE_DIR } from '../grader-images/graderImageRecipes';
import { GradingRunPhaseEnum } from '../grading-runs/enums/gradingRunPhase.enum';
import { GradingStatusEnum } from '../submissions/enums/gradingStatus.enum';
import { SandboxSession } from '../labs/entities/sandbox-session.entity';
import { LabRun } from '../labs/entities/lab-run.entity';
import {
  SANDBOX_EXEC_MAX_SECONDS,
  SANDBOX_EXEC_OUTPUT_BYTES,
  SANDBOX_IDLE_MINUTES,
  SANDBOX_MAX_MINUTES,
  SANDBOX_SESSION_LABEL,
  SandboxSessionEndReasonEnum,
  SandboxSessionStatusEnum,
  SandboxStageEnum,
  ShellContainerEnum,
} from '../labs/enums/sandboxSession.enum';
import type { CheckpointRecord } from '../labs/checkpoints';
import { LiveOutputPublisher } from '../labs/liveOutput';
import { ShellRelay } from '../labs/relay';
import { stackOf } from '../logging/stackOf';
import {
  finishLabRun,
  labActivityLog,
  labGraderZip,
  removeLabGraderIfUnused,
  resolveLabConfig,
  sampleAnswer,
  saveLabCheckpoint,
} from './labRunner';

const MINUTE_MS = 60_000;
const REAP_EVERY_MS = 30_000;
// Input more often than this doesn't rewrite lastActivityAt every keystroke
const TOUCH_EVERY_MS = 30_000;
// At most this many terminals in each of a session's containers
export const MAX_SHELLS_PER_CONTAINER = 3;
// A shell's exit code when it was killed: 128 + SIGKILL
const KILLED_EXIT_CODE = 137;
// How long a killed terminal waits before it opens a new shell
const REOPEN_AFTER_MS = 250;
const WORKER_ID = `${os.hostname()}:${process.pid}`;

interface LiveSession {
  /** Null while it's being replaced (or before the first one starts). */
  container: GradingContainer | null;
  /** The pair `container` is the grader's half of, once an isolated session is laid out. */
  pair: GradingPair | null;
  isolated: boolean;
  imageTag: string | null;
  config: ResolvedGraderConfig;
  graderFileName: string;
  jobDir: string;
  graderCopy: string;
  files: JobFiles;
  layers: LayerImages;
  stage: SandboxStageEnum;
  shells: Set<ContainerShell>;
  /** Terminals in each container, counting ones whose shell is still opening. */
  terminals: Record<ShellContainerEnum, number>;
  /** A step change or grader run is in progress. */
  busy: boolean;
  lastTouch: number;
}

/** Where a terminal opens at each step. */
function shellDir(stage: SandboxStageEnum): string {
  if (stage === SandboxStageEnum.SETUP) return '/';
  if (stage === SandboxStageEnum.BUILD) return GRADER_IMAGE_DIR;
  return CONTAINER_WORKSPACE;
}

async function cleanupSessionFiles(jobDir: string, graderCopy: string) {
  await cleanupWorkspace(jobDir);
  await fs.rm(graderCopy, { force: true }).catch(() => undefined);
}

/**
 * Why the reaper should end a session now, or null to leave it. `containerRunning` is null
 * while the session is starting or changing steps: image builds can take longer than the
 * idle limit with nobody typing, so only the age limit applies then.
 */
export function reapReason(
  session: Pick<SandboxSession, 'startedAt' | 'lastActivityAt'>,
  now: number,
  containerRunning: boolean | null,
): SandboxSessionEndReasonEnum | null {
  if (containerRunning === false) {
    return SandboxSessionEndReasonEnum.CONTAINER_STOPPED;
  }
  if (now - session.startedAt.getTime() >= SANDBOX_MAX_MINUTES * MINUTE_MS) {
    return SandboxSessionEndReasonEnum.MAX_AGE;
  }
  if (
    containerRunning !== null &&
    now - session.lastActivityAt.getTime() >= SANDBOX_IDLE_MINUTES * MINUTE_MS
  ) {
    return SandboxSessionEndReasonEnum.IDLE;
  }
  return null;
}

/** Thrown for a request that doesn't fit the session's state; sent back as a 409. */
export class SessionStateError extends Error {}

/**
 * Playground shell sessions, in the sandbox process: starts each session's container,
 * attaches terminals, runs the grader in it on request, and ends sessions (on request,
 * when idle or too old, or when the container stops). Everything here is best effort
 * towards cleanup: a container is never left behind once its session ends.
 */
@Injectable()
export class SessionManager implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(SessionManager.name);
  private readonly live = new Map<number, LiveSession>();
  /** Ended sessions whose containers are still being removed. */
  private readonly closing = new Set<Promise<void>>();
  private reaper?: NodeJS.Timeout;

  constructor(
    private readonly entityManager: EntityManager,
    private readonly imageBuilder: GraderImageBuilder,
  ) {}

  async onApplicationBootstrap() {
    // Containers from before a restart are lost to this process: end their sessions
    try {
      const em = this.entityManager.fork();
      await em.nativeUpdate(
        SandboxSession,
        { status: { $ne: SandboxSessionStatusEnum.ENDED } },
        {
          status: SandboxSessionStatusEnum.ENDED,
          endedAt: new Date(),
          endReason: SandboxSessionEndReasonEnum.SERVER_RESTART,
        },
      );
      const removed = await removeLabeledContainers(SANDBOX_SESSION_LABEL);
      if (removed > 0) {
        this.logger.log(`Removed ${removed} leftover session container(s)`);
      }
      await removeUnusedGradingVolumes();
    } catch (err) {
      this.logger.error('Failed to clean up old sessions', stackOf(err));
    }
    this.reaper = setInterval(() => void this.reap(), REAP_EVERY_MS);
  }

  async onModuleDestroy() {
    if (this.reaper) clearInterval(this.reaper);
    for (const id of [...this.live.keys()]) {
      await this.end(id, SandboxSessionEndReasonEnum.SERVER_RESTART);
    }
    await Promise.all(this.closing);
  }

  /**
   * Start the session in the background, at the step its row asks for. Its row says READY
   * once terminals can attach, or ENDED with an error the teacher can read.
   */
  start(sessionId: number): void {
    void this.startNow(sessionId).catch((err: unknown) =>
      this.logger.error(`Session ${sessionId} failed to start`, stackOf(err)),
    );
  }

  private async startNow(sessionId: number) {
    const em = this.entityManager.fork();
    const session = await em.findOne(
      SandboxSession,
      { id: sessionId },
      { populate: ['lab', 'sample'] },
    );
    if (!session || session.status !== SandboxSessionStatusEnum.STARTING) {
      return;
    }
    const { lab, sample } = session;
    const jobDir = path.join(getJobTempDir(), `lab-session-${sessionId}`);
    // Its own copy, so replacing the lab's grader doesn't pull it out from under the session
    const graderCopy = `${jobDir}-grader.zip`;
    // The zip recorded when the session was created, which the API keeps until the session
    // ends, even if the lab's grader is replaced meanwhile
    const graderFileName = session.graderFileName ?? lab.graderFileName;
    try {
      if (!graderFileName) {
        throw new GradingError('Upload a grader zip before opening a shell');
      }
      const config = await resolveLabConfig(em, lab);
      await fs.mkdir(getJobTempDir(), { recursive: true });
      await fs.copyFile(labGraderZip(graderFileName), graderCopy);
      const files = await prepareJobFiles({
        jobDir,
        graderZip: graderCopy,
        answer: sampleAnswer(sample, lab.id),
        totalPoints: lab.totalPoints,
        config,
        isolated: session.isolated,
      });
      const layers = await this.imageBuilder.layerImages(
        em,
        config,
        graderFileName,
      );
      session.configSnapshot = config;
      session.graderFileName = graderFileName;
      session.setupImageTag = layers.setupTag;
      session.buildImageTag = layers.graderTag;
      await em.flush();

      await em.refresh(session);
      if (session.status !== SandboxSessionStatusEnum.STARTING) {
        await cleanupSessionFiles(jobDir, graderCopy);
        await this.releaseGrader(graderFileName);
        return;
      }
      this.live.set(sessionId, {
        container: null,
        pair: null,
        isolated: session.isolated,
        imageTag: null,
        config,
        graderFileName,
        jobDir,
        graderCopy,
        files,
        layers,
        stage: session.stage,
        shells: new Set(),
        terminals: { GRADER: 0, STUDENT: 0 },
        busy: false,
        lastTouch: Date.now(),
      });
    } catch (err) {
      await cleanupSessionFiles(jobDir, graderCopy);
      session.status = SandboxSessionStatusEnum.ENDED;
      session.endedAt = new Date();
      session.endReason = SandboxSessionEndReasonEnum.ERROR;
      session.error = toGradingErrorReason(err);
      await em.flush();
      await this.releaseGrader(graderFileName);
      if (!(err instanceof GradingError)) throw err;
      return;
    }
    const target = session.stage;
    if (target === SandboxStageEnum.RUN) {
      if (await this.moveTo(sessionId, SandboxStageEnum.WORKSPACE)) {
        await this.startRun(sessionId);
      }
    } else {
      await this.moveTo(sessionId, target);
    }
  }

  private requireLive(sessionId: number): LiveSession {
    const live = this.live.get(sessionId);
    if (!live) {
      throw new SessionStateError('This session is not running');
    }
    return live;
  }

  /**
   * Move the session to a step, in the background (the row says CHANGING until it's there).
   * RUN runs the grader in the workspace as it is; from setup or build it lays the workspace
   * out first.
   */
  async changeStage(
    sessionId: number,
    target: SandboxStageEnum,
  ): Promise<void> {
    const live = this.requireLive(sessionId);
    if (live.busy) {
      throw new SessionStateError('Wait for the current step to finish');
    }
    if (target === SandboxStageEnum.SETUP && !live.layers.setupTag) {
      throw new SessionStateError('These settings have no setup command');
    }
    if (target === SandboxStageEnum.BUILD && !live.layers.graderTag) {
      throw new SessionStateError('This lab has no build command');
    }
    if (target === SandboxStageEnum.RUN) {
      if (
        live.stage === SandboxStageEnum.WORKSPACE ||
        live.stage === SandboxStageEnum.RUN
      ) {
        await this.startRun(sessionId);
        return;
      }
      // Marked as changing before replying, so the page follows the move from the start
      const marked = await this.markMove(sessionId, SandboxStageEnum.WORKSPACE);
      if (!marked) return;
      void this.finishMove(sessionId, marked, SandboxStageEnum.WORKSPACE)
        .then((moved) => (moved ? this.startRun(sessionId) : undefined))
        .catch((err: unknown) =>
          this.logger.error(`Session ${sessionId} failed`, stackOf(err)),
        );
      return;
    }
    const marked = await this.markMove(sessionId, target);
    if (!marked) return;
    void this.finishMove(sessionId, marked, target).catch((err: unknown) =>
      this.logger.error(`Session ${sessionId} failed`, stackOf(err)),
    );
  }

  /** Start the current step over: a fresh container, or the workspace laid out again. */
  async reset(sessionId: number): Promise<void> {
    const live = this.requireLive(sessionId);
    if (live.busy) {
      throw new SessionStateError('Wait for the current step to finish');
    }
    const target =
      live.stage === SandboxStageEnum.RUN
        ? SandboxStageEnum.WORKSPACE
        : live.stage;
    const marked = await this.markMove(sessionId, target);
    if (!marked) return;
    void this.finishMove(sessionId, marked, target).catch((err: unknown) =>
      this.logger.error(`Session ${sessionId} failed`, stackOf(err)),
    );
  }

  /**
   * Put the container at a step. Setup and build start a fresh container from that layer's
   * image; the workspace is laid out again in place when the container already runs the
   * top image, or in a fresh one. True when it got there. A failure that leaves no
   * container ends the session; otherwise the session stays where it was, with the error.
   */
  private async moveTo(
    sessionId: number,
    target: SandboxStageEnum,
  ): Promise<boolean> {
    const live = await this.markMove(sessionId, target);
    return live ? this.finishMove(sessionId, live, target) : false;
  }

  /** Claim the session for a move and record it (CHANGING), before any work starts. */
  private async markMove(
    sessionId: number,
    target: SandboxStageEnum,
  ): Promise<LiveSession | null> {
    const live = this.live.get(sessionId);
    if (!live) return null;
    live.busy = true;
    try {
      await this.entityManager.fork().nativeUpdate(
        SandboxSession,
        { id: sessionId, status: { $ne: SandboxSessionStatusEnum.ENDED } },
        {
          // A first start stays STARTING
          ...(live.container && { status: SandboxSessionStatusEnum.CHANGING }),
          stage: target,
          error: null,
        },
      );
    } catch (err) {
      live.busy = false;
      throw err;
    }
    return live;
  }

  private async finishMove(
    sessionId: number,
    live: LiveSession,
    target: SandboxStageEnum,
  ): Promise<boolean> {
    const em = this.entityManager.fork();
    const stillOpen = () => this.live.get(sessionId) === live;
    try {
      const layOut =
        target === SandboxStageEnum.WORKSPACE ||
        target === SandboxStageEnum.RUN;
      const image: RunImage =
        target === SandboxStageEnum.SETUP && live.layers.setupTag
          ? { tag: live.layers.setupTag, graderBaked: false }
          : target === SandboxStageEnum.BUILD && live.layers.graderTag
            ? { tag: live.layers.graderTag, graderBaked: true }
            : live.layers.runImage;

      const paired = layOut && live.isolated;
      if (paired && live.pair) {
        await live.pair.reset();
      } else if (
        layOut &&
        !paired &&
        live.container &&
        live.imageTag === image.tag
      ) {
        await live.container.resetWorkspace();
      } else {
        // Terminals in the old container end with it; the page opens new ones
        for (const shell of live.shells) shell.stream.end();
        live.shells.clear();
        const old = live.pair ?? live.container;
        live.container = null;
        live.pair = null;
        live.imageTag = null;
        await old?.remove();
        const options = {
          // Outlives the longest session a little; the reaper removes it before then
          lifetimeSeconds: (SANDBOX_MAX_MINUTES + 5) * 60,
          labels: { [SANDBOX_SESSION_LABEL]: String(sessionId) },
        };
        const started = paired
          ? await GradingPair.start({
              files: live.files,
              config: live.config,
              graderImage: image,
              studentImage: studentImageOf(live.layers),
              container: options,
            })
          : await GradingContainer.start(
              live.isolated
                ? { ...live.files, studentZip: null, studentFile: null }
                : live.files,
              live.config,
              image,
              options,
            );
        if (!stillOpen()) {
          await started.remove();
          return false;
        }
        if (started instanceof GradingPair) {
          live.pair = started;
          live.container = started.grader;
        } else {
          live.container = started;
        }
        live.imageTag = image.tag;
        if (layOut) await started.prepare();
      }
      if (!stillOpen()) return false;
      live.stage = target;
      await em.nativeUpdate(
        SandboxSession,
        { id: sessionId, status: { $ne: SandboxSessionStatusEnum.ENDED } },
        {
          status: SandboxSessionStatusEnum.READY,
          stage: target,
          containerId: live.container?.id ?? null,
          lastActivityAt: new Date(),
        },
      );
      live.lastTouch = Date.now();
      return true;
    } catch (err) {
      if (!(err instanceof GradingError)) {
        this.logger.error(
          `Session ${sessionId} step change failed`,
          stackOf(err),
        );
      }
      if (!stillOpen()) return false;
      if (!live.container) {
        await em.nativeUpdate(
          SandboxSession,
          { id: sessionId },
          { error: toGradingErrorReason(err) },
        );
        await this.end(sessionId, SandboxSessionEndReasonEnum.ERROR);
        return false;
      }
      await em.nativeUpdate(
        SandboxSession,
        { id: sessionId, status: { $ne: SandboxSessionStatusEnum.ENDED } },
        {
          status: SandboxSessionStatusEnum.READY,
          stage: live.stage,
          error: toGradingErrorReason(err),
        },
      );
      return false;
    } finally {
      live.busy = false;
    }
  }

  /**
   * Run the grader's command in the session's workspace, as it is now, and record it as a
   * lab run with checkpoints before and after. Returns once the run is recorded.
   */
  private async startRun(sessionId: number): Promise<void> {
    const live = this.requireLive(sessionId);
    const container = live.container;
    if (live.busy || !container) {
      throw new SessionStateError('Wait for the current step to finish');
    }
    live.busy = true;
    // Running again in the same workspace: the last run's results must not count for this one
    const rerun = live.stage === SandboxStageEnum.RUN;
    const em = this.entityManager.fork();
    let run: LabRun;
    try {
      const session = await em.findOneOrFail(
        SandboxSession,
        { id: sessionId },
        { populate: ['lab', 'sample'] },
      );
      run = em.create(LabRun, {
        lab: session.lab,
        sample: session.sample,
        status: GradingStatusEnum.RUNNING,
        startedAt: new Date(),
        workerId: WORKER_ID,
        configSnapshot: live.config,
        isolated: live.isolated,
        graderFileName: live.graderFileName,
        phase: GradingRunPhaseEnum.RUN,
      });
      await em.persist(run).flush();
      session.lastRun = run;
      session.stage = SandboxStageEnum.RUN;
      await em.flush();
      live.stage = SandboxStageEnum.RUN;
    } catch (err) {
      live.busy = false;
      throw err;
    }
    await this.touch(sessionId, true);

    void (async () => {
      const outcome: RunOutcome = {};
      const checkpoints: CheckpointRecord[] = [];
      const liveOutput = new LiveOutputPublisher(run.id);
      try {
        if (rerun) {
          await container.removeFiles(
            [live.config.outputFilePath, live.config.reportFilePath].filter(
              (f): f is string => !!f,
            ),
          );
        }
        await saveLabCheckpoint(container, run, 'before', checkpoints);
        const output = await runInContainer(container, {
          config: live.config,
          outcome,
          activityLog: labActivityLog(run.id),
          label: `session ${sessionId} run ${run.id}`,
          hooks: {
            afterRun: async (c) => {
              await saveLabCheckpoint(c, run, 'after', checkpoints);
            },
            onOutput: liveOutput.push,
          },
        });
        finishLabRun(run, outcome, { ok: true, output });
      } catch (err) {
        finishLabRun(run, outcome, { ok: false, error: err });
      } finally {
        live.busy = false;
        await em
          .flush()
          .catch((err: unknown) =>
            this.logger.error(`Failed to save run ${run.id}`, stackOf(err)),
          );
      }
      await liveOutput.finish();
      // A run that timed out kills the container, which ends the session
      if (this.live.get(sessionId) === live && !(await container.isRunning())) {
        await this.end(
          sessionId,
          SandboxSessionEndReasonEnum.CONTAINER_STOPPED,
        );
      }
    })();
  }

  /**
   * End the session: close its terminals and record why. Its container is removed in the
   * background, since that can take over a minute on a busy server.
   */
  async end(
    sessionId: number,
    reason: SandboxSessionEndReasonEnum,
  ): Promise<void> {
    const live = this.live.get(sessionId);
    this.live.delete(sessionId);
    if (live) {
      for (const shell of live.shells) shell.stream.end();
    }
    try {
      await this.entityManager.fork().nativeUpdate(
        SandboxSession,
        { id: sessionId, status: { $ne: SandboxSessionStatusEnum.ENDED } },
        {
          status: SandboxSessionStatusEnum.ENDED,
          endedAt: new Date(),
          endReason: reason,
        },
      );
    } catch (err) {
      this.logger.error(`Failed to end session ${sessionId}`, stackOf(err));
    }
    this.logger.log(`Session ${sessionId} ended (${reason})`);
    if (live) {
      const closing = this.cleanUp(live).finally(() =>
        this.closing.delete(closing),
      );
      this.closing.add(closing);
    }
  }

  /** After the session's row says ENDED, which is what lets its grader zip go. */
  private async cleanUp(live: LiveSession): Promise<void> {
    await (live.pair ?? live.container)?.remove();
    await cleanupSessionFiles(live.jobDir, live.graderCopy);
    await this.releaseGrader(live.graderFileName);
  }

  /** Delete a replaced grader zip once this session no longer holds it. */
  private async releaseGrader(graderFileName: string | null | undefined) {
    await removeLabGraderIfUnused(this.entityManager, graderFileName).catch(
      (err: unknown) =>
        this.logger.error(
          `Failed to delete grader ${graderFileName}`,
          stackOf(err),
        ),
    );
  }

  /**
   * Connect a browser terminal (through the API) to a new shell in one of the session's
   * containers. Binary frames are terminal bytes both ways; text frames carry JSON control
   * messages: {"type":"resize","cols","rows"} from the browser, {"type":"exit"} back when the
   * shell ends.
   *
   * The student container's helper kills everything in it after each `submission` command, as
   * in real grading, and a reset restarts it. A terminal there gets a new shell when that
   * happens, instead of ending.
   */
  async attachShell(
    sessionId: number,
    socket: WebSocket,
    cols: number,
    rows: number,
    target: ShellContainerEnum = ShellContainerEnum.GRADER,
  ): Promise<void> {
    const live = this.requireLive(sessionId);
    const inStudent = target === ShellContainerEnum.STUDENT;
    const { pair } = live;
    const container = inStudent ? pair?.student : live.container;
    if (!container) {
      throw new SessionStateError(
        inStudent && live.container
          ? 'The student container starts at the "Workspace laid out" step'
          : 'The container is being replaced',
      );
    }
    if (live.terminals[target] >= MAX_SHELLS_PER_CONTAINER) {
      throw new SessionStateError(
        `Up to ${MAX_SHELLS_PER_CONTAINER} terminals can be open per container`,
      );
    }
    // Listen before the shell opens, so keys typed meanwhile aren't lost
    const early: { buffer: Buffer; isBinary: boolean }[] = [];
    let shell: ContainerShell | null = null;
    let reopening = false;
    let size = { cols, rows };
    let socketClosed = false;
    const handle = (buffer: Buffer, isBinary: boolean) => {
      const control = isBinary ? null : parseControl(buffer.toString('utf8'));
      if (control) size = control;
      if (!shell) {
        // Keys meant for a shell that was just killed aren't given to the next one
        if (!reopening && early.length < 100) early.push({ buffer, isBinary });
        return;
      }
      if (control) {
        void shell.resize(control.cols, control.rows);
        return;
      }
      shell.stream.write(buffer);
      void this.touch(sessionId);
    };
    socket.on('message', (data, isBinary) => {
      const buffer = Array.isArray(data)
        ? Buffer.concat(data)
        : Buffer.from(
            data instanceof ArrayBuffer ? new Uint8Array(data) : data,
          );
      handle(buffer, isBinary);
    });
    // A bad frame closes the socket too; without a listener it would end the process
    socket.on('error', () => socket.terminate());

    live.terminals[target]++;
    let counted = true;
    const release = () => {
      if (counted) live.terminals[target]--;
      counted = false;
    };
    socket.on('close', () => {
      socketClosed = true;
      release();
      if (shell) {
        live.shells.delete(shell);
        shell.stream.end();
      }
    });
    const hangUp = () => {
      release();
      if (socket.readyState === socket.OPEN) {
        socket.send(JSON.stringify({ type: 'exit' }));
        socket.close(1000, 'Shell ended');
      }
    };

    const open = async () => {
      const opened = await container.openShell(
        size.cols,
        size.rows,
        inStudent
          ? containerWorkspacePath(live.config.studentDir)
          : shellDir(live.stage),
      );
      // The session may have ended or moved on while it opened
      if (socketClosed || (inStudent && !this.hasPair(sessionId, live, pair))) {
        opened.stream.end();
        if (!socketClosed) hangUp();
        return;
      }
      shell = opened;
      live.shells.add(opened);

      const relay = new ShellRelay(socket, opened.stream);
      const stopRelay = () => relay.stop();
      socket.on('close', stopRelay);
      opened.stream.on('data', (chunk: Buffer) => relay.send(chunk, true));
      let ended = false;
      const closed = () => {
        if (ended) return;
        ended = true;
        socket.off('close', stopRelay);
        live.shells.delete(opened);
        shell = null;
        if (socketClosed) return;
        if (!inStudent) return hangUp();
        reopening = true;
        void reopen(opened).catch((err: unknown) => {
          this.logger.warn(
            `Couldn't reopen a terminal in session ${sessionId}: ${stackOf(err)}`,
          );
          hangUp();
        });
      };
      opened.stream.on('end', closed);
      opened.stream.on('close', closed);
      opened.stream.on('error', closed);
    };

    /** A new shell when the last one was killed; hangs up when it ended by itself. */
    const reopen = async (last: ContainerShell) => {
      const code = await last.exitCode();
      if (code !== null && code !== KILLED_EXIT_CODE && !live.busy) {
        return hangUp();
      }
      const canGoOn = () =>
        !socketClosed && this.hasPair(sessionId, live, pair);
      if (canGoOn()) {
        const why = 'Processes in this container were stopped.';
        socket.send(Buffer.from(`\r\n\x1b[2m[${why}]\x1b[0m\r\n`), {
          binary: true,
        });
      }
      // A grader run can use many commands, each of which would kill the new shell too
      do {
        await new Promise((resolve) => setTimeout(resolve, REOPEN_AFTER_MS));
      } while (live.busy && canGoOn());
      if (!canGoOn()) return hangUp();
      await open();
      reopening = false;
    };

    try {
      await open();
    } catch (err) {
      release();
      throw err;
    }
    await this.touch(sessionId, true);
    for (const { buffer, isBinary } of early.splice(0)) {
      handle(buffer, isBinary);
    }
  }

  /** Whether the session is still open, with these two containers. */
  private hasPair(
    sessionId: number,
    live: LiveSession,
    pair: GradingPair | null,
  ): boolean {
    return this.live.get(sessionId) === live && live.pair === pair;
  }

  /**
   * Run one command in the session's container, where a terminal at this step would open,
   * and give back its output. For agents, which can't drive an interactive terminal.
   */
  async exec(
    sessionId: number,
    command: string,
    timeoutSeconds: number,
  ): Promise<CommandResult> {
    const live = this.requireLive(sessionId);
    const container = live.container;
    if (!container) {
      throw new SessionStateError(
        'The container is being replaced; wait for the step to finish',
      );
    }
    await this.touch(sessionId, true);
    const result = await container.runCommand(
      command,
      Math.min(
        Math.max(1, Math.round(timeoutSeconds)),
        SANDBOX_EXEC_MAX_SECONDS,
      ),
      shellDir(live.stage),
      SANDBOX_EXEC_OUTPUT_BYTES,
    );
    // An exec that overran kills the container, which ends the session
    if (
      result.timedOut &&
      this.live.get(sessionId) === live &&
      !(await container.isRunning())
    ) {
      await this.end(sessionId, SandboxSessionEndReasonEnum.CONTAINER_STOPPED);
    }
    return result;
  }

  /** Note activity, so the reaper doesn't end a session someone is using. */
  async touch(sessionId: number, force = false) {
    const live = this.live.get(sessionId);
    if (!live) return;
    const now = Date.now();
    if (!force && now - live.lastTouch < TOUCH_EVERY_MS) return;
    live.lastTouch = now;
    await this.entityManager
      .fork()
      .nativeUpdate(
        SandboxSession,
        { id: sessionId },
        { lastActivityAt: new Date(now) },
      )
      .catch((err: unknown) =>
        this.logger.error(`Failed to touch session ${sessionId}`, stackOf(err)),
      );
  }

  /** End sessions that are idle, too old, or whose container stopped. */
  async reap(now = Date.now()) {
    try {
      const sessions = await this.entityManager.fork().find(SandboxSession, {
        status: { $ne: SandboxSessionStatusEnum.ENDED },
      });
      // Rows the API ended while this process couldn't be reached
      const open = new Set(sessions.map((session) => session.id));
      for (const id of [...this.live.keys()]) {
        if (!open.has(id)) await this.end(id, SandboxSessionEndReasonEnum.USER);
      }
      for (const session of sessions) {
        const live = this.live.get(session.id);
        const running =
          session.status === SandboxSessionStatusEnum.READY
            ? live?.container
              ? await live.container.isRunning()
              : false
            : null;
        const reason = reapReason(session, now, running);
        if (reason) await this.end(session.id, reason);
      }
    } catch (err) {
      this.logger.error('Failed to reap sessions', stackOf(err));
    }
  }
}

/** A resize message from the browser, or null for terminal input. */
export function parseControl(
  text: string,
): { cols: number; rows: number } | null {
  if (!text.startsWith('{')) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'type' in parsed &&
      parsed.type === 'resize' &&
      'cols' in parsed &&
      'rows' in parsed &&
      typeof parsed.cols === 'number' &&
      typeof parsed.rows === 'number'
    ) {
      const clamp = (n: number) => Math.max(1, Math.min(500, Math.floor(n)));
      return { cols: clamp(parsed.cols), rows: clamp(parsed.rows) };
    }
  } catch {
    // Not JSON: plain input that happens to start with "{"
  }
  return null;
}
