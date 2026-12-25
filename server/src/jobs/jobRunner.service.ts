import {
  BeforeApplicationShutdown,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { type FilterQuery, LockMode } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { User } from '../users/entities/user.entity';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { PROCESS_ID } from '../logging/dbLogger';
import { stackOf } from '../logging/stackOf';
import { PlatformJob } from './entities/platform-job.entity';
import { JobRun } from './entities/job-run.entity';
import { JobRunStatusEnum } from './enums/jobRunStatus.enum';
import { JobRunTriggerEnum } from './enums/jobRunTrigger.enum';
import { JOB_DEFINITIONS, JobDefinition } from './jobDefinition';
import { nextRunAfter } from './schedule';
import { NotificationsService } from '../notifications/notifications.service';

const MINUTE_MS = 60 * 1000;
// A running job's process refreshes heartbeatAt this often
export const HEARTBEAT_MS = MINUTE_MS;
// A claim with no heartbeat for this long is from a process that stopped mid-run, so it is released
export const STALE_CLAIM_MS = 10 * MINUTE_MS;
const MAX_ERROR_CHARS = 16 * 1024;

/** Whether this process runs jobs on their schedules. SCHEDULED_JOBS=off stops it; Run now still works. */
export function scheduledJobsEnabled(): boolean {
  return process.env.SCHEDULED_JOBS !== 'off';
}

/**
 * Runs platform jobs in the API process. Every minute it starts the jobs that are due.
 * The schedule lives in the platform_job table, and a process claims a job with a
 * conditional update before running it, so with several API processes each run
 * happens once.
 */
@Injectable()
export class JobRunner
  implements OnApplicationBootstrap, BeforeApplicationShutdown
{
  private readonly logger = new Logger(JobRunner.name);
  private readonly byKey: Map<string, JobDefinition>;
  // Runs this process started that haven't finished
  private readonly inFlight = new Set<Promise<void>>();
  private ticking = false;
  // No new runs start once shutdown begins
  private shuttingDown = false;

  constructor(
    private readonly em: EntityManager,
    @Inject(JOB_DEFINITIONS) readonly definitions: JobDefinition[],
    private readonly notifications: NotificationsService,
  ) {
    this.byKey = new Map(definitions.map((job) => [job.key, job]));
  }

  definition(key: string): JobDefinition {
    const job = this.byKey.get(key);
    if (!job) throw new NotFoundException(`No job "${key}"`);
    return job;
  }

  async onApplicationBootstrap() {
    try {
      await this.syncJobs();
    } catch (err) {
      // Tried again on the next tick or admin request
      this.logger.error('Could not add rows for new jobs', stackOf(err));
    }
  }

  /**
   * Makes sure every job has its row: startup may not have been able to add them, and
   * seeding the database again while the server runs deletes them.
   */
  async ensureJobRows(): Promise<void> {
    const saved = await this.em
      .fork()
      .count(PlatformJob, { key: { $in: [...this.byKey.keys()] } });
    if (saved < this.byKey.size) await this.syncJobs();
  }

  /**
   * Adds a row for each job that doesn't have one yet. A new job first runs right away, or
   * at its cron schedule's next time when it has one.
   */
  async syncJobs() {
    const now = new Date();
    await this.em.fork().upsertMany(
      PlatformJob,
      this.definitions.map((job) => {
        const schedule = {
          everyMinutes: job.defaultEveryMinutes,
          cron: job.defaultCron ?? null,
          timezone: job.defaultCron ? (job.defaultTimezone ?? 'UTC') : null,
        };
        return {
          key: job.key,
          ...schedule,
          nextRunAt: schedule.cron ? nextRunAfter(schedule, now) : now,
          updatedAt: now,
        };
      }),
      { onConflictFields: ['key'], onConflictAction: 'ignore' },
    );
  }

  async beforeApplicationShutdown() {
    this.shuttingDown = true;
    await this.whenIdle();
  }

  /** Resolves once the runs this process started have finished. */
  async whenIdle(): Promise<void> {
    await Promise.all([...this.inFlight]);
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async tick() {
    // A slow job can outlast a minute; the next tick waits for it instead of overlapping
    if (!scheduledJobsEnabled() || this.ticking || this.shuttingDown) return;
    this.ticking = true;
    try {
      await this.runDueJobs();
    } catch (err) {
      this.logger.error('Could not check for due jobs', stackOf(err));
    } finally {
      this.ticking = false;
    }
  }

  /** Runs, one after another, the jobs whose schedule has come due. */
  async runDueJobs(now = new Date()): Promise<void> {
    await this.ensureJobRows();
    await this.releaseStaleClaims(now);
    const due = await this.em
      .fork()
      .find(
        PlatformJob,
        { enabled: true, runningSince: null, nextRunAt: { $lte: now } },
        { orderBy: { nextRunAt: 'asc' } },
      );
    for (const row of due) {
      const job = this.byKey.get(row.key);
      if (!job) continue;
      const started = await this.start(job, JobRunTriggerEnum.SCHEDULED, now);
      await started?.done;
    }
  }

  /** Starts a job now for an admin. Resolves once it has started, not when it finishes. */
  async runNow(key: string, user: JwtPayload): Promise<JobRun> {
    const job = this.definition(key);
    if (this.shuttingDown) {
      throw new ServiceUnavailableException(
        'The server is restarting. Try again in a moment.',
      );
    }
    const now = new Date();
    await this.ensureJobRows();
    // Ticks do this too, but they don't run with SCHEDULED_JOBS=off
    await this.releaseStaleClaims(now);
    const started = await this.start(job, JobRunTriggerEnum.MANUAL, now, user);
    if (!started) {
      const row = await this.em.fork().findOne(PlatformJob, { key });
      if (!row) {
        throw new ServiceUnavailableException(
          "This job isn't set up in the database yet. Try again in a moment.",
        );
      }
      throw new ConflictException('This job is already running');
    }
    return started.run;
  }

  /**
   * Claims the job and records a run, then runs it in the background. Null when the job
   * is already running, (for a scheduled run) another process got to it first, or the
   * process is shutting down.
   */
  private async start(
    job: JobDefinition,
    trigger: JobRunTriggerEnum,
    now: Date,
    user?: JwtPayload,
  ): Promise<{ run: JobRun; done: Promise<void> } | null> {
    if (this.shuttingDown) return null;
    const em = this.em.fork();
    const where: FilterQuery<PlatformJob> = {
      key: job.key,
      runningSince: null,
    };
    if (trigger === JobRunTriggerEnum.SCHEDULED) {
      where.enabled = true;
      where.nextRunAt = { $lte: now };
    }
    // One UPDATE, so of two processes claiming at once only one changes the row
    const claimed = await em.nativeUpdate(PlatformJob, where, {
      runningSince: now,
      heartbeatAt: now,
    });
    if (claimed === 0) return null;

    let run: JobRun;
    try {
      run = em.create(JobRun, {
        jobKey: job.key,
        trigger,
        triggeredBy: user ? em.getReference(User, user.id) : null,
        triggeredByEmail: user?.email ?? null,
        startedAt: now,
        processId: PROCESS_ID,
      });
      await em.flush();
    } catch (err) {
      await this.release(job.key, now, now);
      throw err;
    }

    const done = this.execute(job, run.id, now);
    this.inFlight.add(done);
    void done.finally(() => this.inFlight.delete(done));
    return { run, done };
  }

  // Never rejects: a failed job is recorded on its run
  private async execute(
    job: JobDefinition,
    runId: number,
    claimedAt: Date,
  ): Promise<void> {
    let result: Record<string, number> | null = null;
    let error: string | null = null;
    // Shows other processes this run is still alive, however long it takes
    const heartbeat = setInterval(() => {
      this.em
        .fork()
        .nativeUpdate(
          PlatformJob,
          { key: job.key, runningSince: claimedAt },
          { heartbeatAt: new Date() },
        )
        .catch((err) =>
          this.logger.warn(`Could not refresh job ${job.key}`, stackOf(err)),
        );
    }, HEARTBEAT_MS);
    try {
      result = await job.run(this.em.fork());
    } catch (err) {
      error = stackOf(err).slice(0, MAX_ERROR_CHARS);
      this.logger.error(`Job ${job.key} failed`, stackOf(err));
    } finally {
      clearInterval(heartbeat);
    }

    const finishedAt = new Date();
    try {
      // Unless it was released as stale meanwhile, which already marked it failed
      await this.em.fork().nativeUpdate(
        JobRun,
        { id: runId, status: JobRunStatusEnum.RUNNING },
        {
          status: error ? JobRunStatusEnum.FAILED : JobRunStatusEnum.SUCCEEDED,
          finishedAt,
          result,
          error,
        },
      );
      await this.release(job.key, claimedAt, finishedAt);
      if (error) {
        await this.notifications.notifyJobFailed(job.key, job.name, error);
      }
    } catch (err) {
      // The claim goes stale and is released later
      this.logger.error(
        `Could not save how job ${job.key} ended`,
        stackOf(err),
      );
    }
  }

  /** Ends our claim and schedules the next run after this one. */
  private async release(key: string, claimedAt: Date, finishedAt: Date) {
    await this.em.fork().transactional(async (em) => {
      // Locked, so a schedule change saved meanwhile is the one counted from
      const row = await em.findOneOrFail(
        PlatformJob,
        { key },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      );
      // Released as stale and maybe claimed again since; that claim is not ours to end
      if (row.runningSince?.getTime() !== claimedAt.getTime()) return;
      row.runningSince = null;
      row.heartbeatAt = null;
      row.nextRunAt = nextRunAfter(row, finishedAt);
    });
  }

  /** Frees jobs whose process stopped mid-run, and marks those runs failed. */
  private async releaseStaleClaims(now: Date) {
    const em = this.em.fork();
    const stale = await em.find(PlatformJob, {
      runningSince: { $ne: null },
      heartbeatAt: { $lt: new Date(now.getTime() - STALE_CLAIM_MS) },
    });
    for (const row of stale) {
      const released = await em.nativeUpdate(
        PlatformJob,
        {
          key: row.key,
          runningSince: row.runningSince,
          heartbeatAt: row.heartbeatAt,
        },
        { runningSince: null, heartbeatAt: null },
      );
      if (released === 0) continue;
      await em.nativeUpdate(
        JobRun,
        { jobKey: row.key, status: JobRunStatusEnum.RUNNING },
        {
          status: JobRunStatusEnum.FAILED,
          finishedAt: now,
          error:
            'Stopped before it finished, probably because the API process running it stopped.',
        },
      );
      this.logger.warn(`Released job ${row.key}, which stopped mid-run`);
    }
  }
}
