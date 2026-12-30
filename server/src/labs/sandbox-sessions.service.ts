import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import type { JwtPayload } from '../common/types/JwtPayload.interface';
import { User } from '../users/entities/user.entity';
import { getPlatformSettings } from '../grader-configs/graderConfigStore';
import { checkIsolation } from '../grader-configs/graderConfigValues';
import { stackOf } from '../logging/stackOf';
import { Lab } from './entities/lab.entity';
import { LabSample } from './entities/lab-sample.entity';
import { SandboxSession } from './entities/sandbox-session.entity';
import {
  SANDBOX_IDLE_MINUTES,
  SANDBOX_MAX_MINUTES,
  SandboxSessionEndReasonEnum,
  SandboxSessionStatusEnum,
  SandboxStageEnum,
} from './enums/sandboxSession.enum';
import { GraderImageBuild } from '../grader-images/entities/grader-image-build.entity';
import { SandboxClient } from './sandboxClient';
import {
  ActiveSandboxSessionDto,
  SandboxImageLogDto,
  SandboxImageLogsDto,
  SandboxSessionDto,
  ShellCommandResultDto,
} from './dto/sandbox-session.dto';

function isCommandResult(value: unknown): value is ShellCommandResultDto {
  return (
    typeof value === 'object' &&
    value !== null &&
    'exitCode' in value &&
    (value.exitCode === null || typeof value.exitCode === 'number') &&
    'timedOut' in value &&
    typeof value.timedOut === 'boolean' &&
    'durationMs' in value &&
    typeof value.durationMs === 'number' &&
    'stdout' in value &&
    typeof value.stdout === 'string' &&
    'stdoutTruncated' in value &&
    typeof value.stdoutTruncated === 'boolean' &&
    'stderr' in value &&
    typeof value.stderr === 'string' &&
    'stderrTruncated' in value &&
    typeof value.stderrTruncated === 'boolean'
  );
}

const OPEN = { $ne: SandboxSessionStatusEnum.ENDED };
// Postgres advisory lock key for starting sessions, so the start limits hold under races
const START_LOCK_KEY = 4_300_001;

/**
 * Playground shell sessions, from the API's side: who may open one and how many run at
 * once. The sandbox process (SessionManager) runs the containers; this asks it to.
 */
@Injectable()
export class SandboxSessionsService {
  private readonly logger = new Logger(SandboxSessionsService.name);

  constructor(
    private readonly em: EntityManager,
    private readonly sandbox: SandboxClient,
  ) {}

  /** One of the teacher's sessions. */
  async findOwned(sessionId: number, userId: number): Promise<SandboxSession> {
    const session = await this.em.findOne(
      SandboxSession,
      { id: sessionId, owner: userId },
      { populate: ['sample'] },
    );
    if (!session) {
      throw new NotFoundException(`Session with id ${sessionId} not found`);
    }
    return session;
  }

  /**
   * The session's status, for the shell proxy: it runs outside a request, so it can't use
   * the request's entity manager. Null when the session isn't this teacher's.
   */
  async statusFor(
    sessionId: number,
    userId: number,
  ): Promise<SandboxSessionStatusEnum | null> {
    const session = await this.em
      .fork()
      .findOne(SandboxSession, { id: sessionId, owner: userId });
    return session?.status ?? null;
  }

  async active(
    labId: number,
    user: JwtPayload,
  ): Promise<ActiveSandboxSessionDto> {
    await this.ownedLab(labId, user);
    const [session, settings] = await Promise.all([
      this.em.findOne(
        SandboxSession,
        { lab: labId, owner: user.id },
        { populate: ['sample'], orderBy: { id: 'desc' } },
      ),
      getPlatformSettings(this.em),
    ]);
    return {
      // A session that ended still shows why, until the teacher starts another
      session: session ? toDto(session) : null,
      shellEnabled: settings.sandboxShellEnabled,
    };
  }

  /** Start a session on one sample; the teacher's other session (if any) ends first. */
  async start(
    labId: number,
    user: JwtPayload,
    sampleId: number,
    stage: SandboxStageEnum = SandboxStageEnum.WORKSPACE,
    {
      agentName = null,
      isolated = false,
    }: {
      /** The access token's name, when a coding agent starts it. */
      agentName?: string | null;
      /** Run the submission in a container of its own. */
      isolated?: boolean;
    } = {},
  ): Promise<SandboxSessionDto> {
    const lab = await this.ownedLab(labId, user);
    const sample = await this.em.findOne(LabSample, {
      id: sampleId,
      lab: lab.id,
    });
    if (!sample) {
      throw new NotFoundException(`Sample with id ${sampleId} not found`);
    }
    if (!lab.graderFileName) {
      throw new BadRequestException(
        'Upload a grader zip before opening a shell',
      );
    }
    const settings = await getPlatformSettings(this.em);
    if (isolated) {
      const problems = checkIsolation(lab.settings, settings);
      if (problems.length > 0) throw new BadRequestException(problems);
    }
    if (!settings.sandboxShellEnabled) {
      throw new ForbiddenException('An admin has turned playground shells off');
    }

    // Locked, so two quick starts (a double-click, two tabs) can't both pass the limits
    const session = await this.em.transactional(async (em) => {
      await em.execute('select pg_advisory_xact_lock(?)', [START_LOCK_KEY]);
      // One session per teacher: opening another ends the old one
      const mine = await em.find(SandboxSession, {
        owner: user.id,
        status: OPEN,
      });
      for (const old of mine) {
        await this.endQuietly(em, old, user.id);
      }
      const open = await em.count(SandboxSession, { status: OPEN });
      if (open >= settings.maxSandboxSessions) {
        throw new ConflictException(
          'Too many playground shells are open right now. Try again in a few minutes.',
        );
      }
      const created = em.create(SandboxSession, {
        owner: em.getReference(User, user.id),
        lab,
        sample,
        stage,
        // Holds this zip if the grader is replaced before the session starts
        graderFileName: lab.graderFileName,
        agentName,
        isolated,
      });
      await em.persist(created).flush();
      return created;
    });
    try {
      await this.sandbox.call('start', session.id, user.id);
    } catch (err) {
      session.status = SandboxSessionStatusEnum.ENDED;
      session.endedAt = new Date();
      session.endReason = SandboxSessionEndReasonEnum.ERROR;
      session.error = err instanceof Error ? err.message : 'The sandbox failed';
      await this.em.flush();
      throw err;
    }
    return toDto(session);
  }

  async status(
    sessionId: number,
    user: JwtPayload,
  ): Promise<SandboxSessionDto> {
    return toDto(await this.findOwned(sessionId, user.id));
  }

  /** Move to a step (RUN runs the grader); the session says CHANGING until it's there. */
  async changeStage(
    sessionId: number,
    user: JwtPayload,
    stage: SandboxStageEnum,
  ): Promise<SandboxSessionDto> {
    const session = await this.findReady(sessionId, user.id);
    await this.sandbox.call(`stage/${stage}`, session.id, user.id);
    await this.em.refresh(session);
    return toDto(session);
  }

  /** Run one command in the session's container and give back its output. */
  async exec(
    sessionId: number,
    user: JwtPayload,
    command: string,
    timeoutSeconds: number,
  ): Promise<ShellCommandResultDto> {
    const session = await this.findReady(sessionId, user.id);
    const reply = await this.sandbox.exec(
      session.id,
      user.id,
      command,
      timeoutSeconds,
    );
    if (!isCommandResult(reply)) {
      throw new ServiceUnavailableException(
        'The sandbox sent back something unexpected',
      );
    }
    return reply;
  }

  /** Start the current step over. */
  async reset(sessionId: number, user: JwtPayload): Promise<SandboxSessionDto> {
    const session = await this.findReady(sessionId, user.id);
    await this.sandbox.call('reset', session.id, user.id);
    await this.em.refresh(session);
    return toDto(session);
  }

  /** The setup and build images' build logs, for the steps the session has. */
  async imageLogs(
    sessionId: number,
    user: JwtPayload,
  ): Promise<SandboxImageLogsDto> {
    const session = await this.findOwned(sessionId, user.id);
    const logOf = async (
      tag: string | null | undefined,
    ): Promise<SandboxImageLogDto | null> => {
      if (!tag) return null;
      const build = await this.em.findOne(GraderImageBuild, { tag });
      if (!build) return null;
      return {
        tag,
        status: build.status,
        log: build.log ?? null,
        logTruncated: build.logTruncated,
        error: build.error ?? null,
        finishedAt: build.finishedAt?.toISOString() ?? null,
      };
    };
    return {
      setup: await logOf(session.setupImageTag),
      build: await logOf(session.buildImageTag),
    };
  }

  async end(sessionId: number, user: JwtPayload): Promise<SandboxSessionDto> {
    const session = await this.findOwned(sessionId, user.id);
    if (session.status !== SandboxSessionStatusEnum.ENDED) {
      await this.endQuietly(this.em, session, user.id);
    }
    return toDto(session);
  }

  private async findReady(sessionId: number, userId: number) {
    const session = await this.findOwned(sessionId, userId);
    if (session.status !== SandboxSessionStatusEnum.READY) {
      throw new ConflictException(
        session.status === SandboxSessionStatusEnum.STARTING
          ? 'The shell is still starting'
          : session.status === SandboxSessionStatusEnum.CHANGING
            ? 'Wait for the current step to finish'
            : 'This session has ended',
      );
    }
    return session;
  }

  /**
   * End a session even when the sandbox can't be reached: its row says ENDED either way,
   * and the sandbox removes containers whose rows ended when it next reaps or restarts.
   */
  private async endQuietly(
    em: EntityManager,
    session: SandboxSession,
    userId: number,
  ) {
    try {
      await this.sandbox.call('end', session.id, userId);
    } catch (err) {
      this.logger.warn(
        `The sandbox didn't confirm ending session ${session.id}: ${stackOf(err)}`,
      );
    }
    await em.refresh(session);
    if (session.status !== SandboxSessionStatusEnum.ENDED) {
      session.status = SandboxSessionStatusEnum.ENDED;
      session.endedAt = new Date();
      session.endReason = SandboxSessionEndReasonEnum.USER;
      await em.flush();
    }
  }

  private async ownedLab(labId: number, user: JwtPayload): Promise<Lab> {
    const lab = await this.em.findOne(Lab, { id: labId, owner: user.id });
    if (!lab) {
      throw new NotFoundException(`Lab with id ${labId} not found`);
    }
    return lab;
  }
}

function toDto(session: SandboxSession): SandboxSessionDto {
  return {
    id: session.id,
    labId: session.lab.id,
    sampleId: session.sample.id,
    sampleName: session.sample.name,
    status: session.status,
    startedAt: session.startedAt,
    lastActivityAt: session.lastActivityAt,
    endedAt: session.endedAt ?? null,
    endReason: session.endReason ?? null,
    error: session.error ?? null,
    stage: session.stage,
    isolated: session.isolated,
    hasSetupStep: !!session.setupImageTag,
    hasBuildStep: !!session.buildImageTag,
    configSnapshot: session.configSnapshot ?? null,
    graderFileName: session.graderFileName ?? null,
    lastRunId: session.lastRun?.id ?? null,
    agentName: session.agentName ?? null,
    idleMinutes: SANDBOX_IDLE_MINUTES,
    maxMinutes: SANDBOX_MAX_MINUTES,
  };
}
