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
import {
  GradingContainer,
  removeLabeledContainers,
  type ContainerShell,
} from '../submissions/dockerRunner';
import { prepareJobFiles } from '../submissions/prepareWorkspace';
import { cleanupWorkspace } from '../submissions/cleanupWorkspace';
import {
  GradingError,
  toGradingErrorReason,
} from '../submissions/gradingError';
import { runInContainer, type RunOutcome } from '../submissions/runGrader';
import type { ResolvedGraderConfig } from '../grader-configs/graderConfigStore';
import { GraderImageBuilder } from '../grader-images/graderImageBuilder';
import { GradingStatusEnum } from '../submissions/enums/gradingStatus.enum';
import { SandboxSession } from '../labs/entities/sandbox-session.entity';
import { LabRun } from '../labs/entities/lab-run.entity';
import {
  SANDBOX_IDLE_MINUTES,
  SANDBOX_MAX_MINUTES,
  SANDBOX_SESSION_LABEL,
  SandboxSessionEndReasonEnum,
  SandboxSessionStatusEnum,
} from '../labs/enums/sandboxSession.enum';
import type { CheckpointRecord } from '../labs/checkpoints';
import { LiveOutputPublisher } from '../labs/liveOutput';
import { stackOf } from '../logging/stackOf';
import {
  finishLabRun,
  labActivityLog,
  labGraderZip,
  resolveLabConfig,
  sampleAnswer,
  saveLabCheckpoint,
} from './labRunner';

const MINUTE_MS = 60_000;
const REAP_EVERY_MS = 30_000;
// Input more often than this doesn't rewrite lastActivityAt every keystroke
const TOUCH_EVERY_MS = 30_000;
// At most this many terminals per session
export const MAX_SHELLS_PER_SESSION = 3;
const WORKER_ID = `${os.hostname()}:${process.pid}`;

interface LiveSession {
  container: GradingContainer;
  config: ResolvedGraderConfig;
  jobDir: string;
  shells: Set<ContainerShell>;
  /** A grader run or reset is in progress. */
  busy: boolean;
  lastTouch: number;
}

/** Why the reaper should end a session now, or null to leave it. */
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
    now - session.lastActivityAt.getTime() >=
    SANDBOX_IDLE_MINUTES * MINUTE_MS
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
  }

  /**
   * Start the session's container in the background. Its row says READY once terminals can
   * attach, or ENDED with an error the teacher can read.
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
    const jobDir = path.join(os.tmpdir(), `lab-session-${sessionId}`);
    let container: GradingContainer | undefined;
    try {
      if (!lab.graderFileName) {
        throw new GradingError('Upload a grader zip before opening a shell');
      }
      const config = await resolveLabConfig(em, lab);
      session.configSnapshot = config;
      const runImage = await this.imageBuilder.imageForRun(
        em,
        config,
        lab.graderFileName,
      );
      const files = await prepareJobFiles({
        jobDir,
        graderZip: labGraderZip(lab.graderFileName),
        answer: sampleAnswer(sample, lab.id),
        totalPoints: lab.totalPoints,
        config,
      });
      container = await GradingContainer.start(files, config, runImage, {
        // Outlives the longest session a little; the reaper removes it before then
        lifetimeSeconds: (SANDBOX_MAX_MINUTES + 5) * 60,
        labels: { [SANDBOX_SESSION_LABEL]: String(sessionId) },
      });
      await container.prepare();

      // The teacher may have ended it while it started
      await em.refresh(session);
      if (session.status !== SandboxSessionStatusEnum.STARTING) {
        await container.remove();
        await cleanupWorkspace(jobDir);
        return;
      }
      this.live.set(sessionId, {
        container,
        config,
        jobDir,
        shells: new Set(),
        busy: false,
        lastTouch: Date.now(),
      });
      session.status = SandboxSessionStatusEnum.READY;
      session.containerId = container.id;
      session.lastActivityAt = new Date();
      await em.flush();
    } catch (err) {
      await container?.remove();
      await cleanupWorkspace(jobDir);
      session.status = SandboxSessionStatusEnum.ENDED;
      session.endedAt = new Date();
      session.endReason = SandboxSessionEndReasonEnum.ERROR;
      session.error = toGradingErrorReason(err);
      await em.flush();
      if (!(err instanceof GradingError)) throw err;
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
   * Run the grader's command in the session's workspace, as it is now, and record it as a
   * lab run with checkpoints before and after. Returns the run's id right away.
   */
  async runGrader(sessionId: number): Promise<number> {
    const live = this.requireLive(sessionId);
    if (live.busy) {
      throw new SessionStateError('The grader is already running');
    }
    const em = this.entityManager.fork();
    const session = await em.findOneOrFail(
      SandboxSession,
      { id: sessionId },
      { populate: ['lab', 'sample'] },
    );
    const run = em.create(LabRun, {
      lab: session.lab,
      sample: session.sample,
      status: GradingStatusEnum.RUNNING,
      startedAt: new Date(),
      workerId: WORKER_ID,
      configSnapshot: live.config,
      graderFileName: session.lab.graderFileName,
      phase: null,
    });
    await em.persist(run).flush();
    live.busy = true;
    await this.touch(sessionId, true);

    void (async () => {
      const outcome: RunOutcome = {};
      const checkpoints: CheckpointRecord[] = [];
      const liveOutput = new LiveOutputPublisher(run.id);
      try {
        await saveLabCheckpoint(live.container, run, 'before', checkpoints);
        const output = await runInContainer(live.container, {
          config: live.config,
          outcome,
          activityLog: labActivityLog(run.id),
          label: `session ${sessionId} run ${run.id}`,
          hooks: {
            afterRun: async (container) => {
              await saveLabCheckpoint(container, run, 'after', checkpoints);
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
      if (!(await live.container.isRunning())) {
        await this.end(
          sessionId,
          SandboxSessionEndReasonEnum.CONTAINER_STOPPED,
        );
      }
    })();
    return run.id;
  }

  /** Empty the workspace and lay the sample and grader out again. */
  async reset(sessionId: number): Promise<void> {
    const live = this.requireLive(sessionId);
    if (live.busy) {
      throw new SessionStateError('Wait for the grader to finish first');
    }
    live.busy = true;
    try {
      await live.container.resetWorkspace();
    } finally {
      live.busy = false;
    }
    await this.touch(sessionId, true);
  }

  /** End the session: close its terminals, remove its container, record why. */
  async end(
    sessionId: number,
    reason: SandboxSessionEndReasonEnum,
  ): Promise<void> {
    const live = this.live.get(sessionId);
    this.live.delete(sessionId);
    if (live) {
      for (const shell of live.shells) shell.stream.end();
      await live.container.remove();
      await cleanupWorkspace(live.jobDir);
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
  }

  /**
   * Connect a browser terminal (through the API) to a new shell in the container.
   * Binary frames are terminal bytes both ways; text frames carry JSON control messages:
   * {"type":"resize","cols","rows"} from the browser, {"type":"exit"} back when the shell ends.
   */
  async attachShell(
    sessionId: number,
    socket: WebSocket,
    cols: number,
    rows: number,
  ): Promise<void> {
    const live = this.requireLive(sessionId);
    if (live.shells.size >= MAX_SHELLS_PER_SESSION) {
      throw new SessionStateError(
        `At most ${MAX_SHELLS_PER_SESSION} terminals per session`,
      );
    }
    // Listen before the shell opens, so keys typed meanwhile aren't lost
    const early: { buffer: Buffer; isBinary: boolean }[] = [];
    let shell: ContainerShell | null = null;
    let socketClosed = false;
    const handle = (buffer: Buffer, isBinary: boolean) => {
      if (!shell) {
        if (early.length < 100) early.push({ buffer, isBinary });
        return;
      }
      if (!isBinary) {
        const control = parseControl(buffer.toString('utf8'));
        if (control) {
          void shell.resize(control.cols, control.rows);
          return;
        }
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
    socket.on('close', () => {
      socketClosed = true;
      if (shell) {
        live.shells.delete(shell);
        shell.stream.end();
      }
    });

    const opened = await live.container.openShell(cols, rows);
    if (socketClosed) {
      opened.stream.end();
      return;
    }
    shell = opened;
    live.shells.add(opened);
    await this.touch(sessionId, true);

    opened.stream.on('data', (chunk: Buffer) => {
      if (socket.readyState === socket.OPEN) {
        socket.send(chunk, { binary: true });
      }
    });
    const closed = () => {
      live.shells.delete(opened);
      if (socket.readyState === socket.OPEN) {
        socket.send(JSON.stringify({ type: 'exit' }));
        socket.close(1000, 'Shell ended');
      }
    };
    opened.stream.on('end', closed);
    opened.stream.on('close', closed);
    opened.stream.on('error', closed);
    for (const { buffer, isBinary } of early.splice(0)) {
      handle(buffer, isBinary);
    }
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
            ? live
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
