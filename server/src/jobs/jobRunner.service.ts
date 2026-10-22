import {
  BeforeApplicationShutdown,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { type FilterQuery } from '@mikro-orm/core';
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

const MINUTE_MS = 60 * 1000;
// A claim older than this is from a process that stopped mid-run, so it is released
export const STALE_CLAIM_MS = 60 * MINUTE_MS;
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

  constructor(
    private readonly em: EntityManager,
    @Inject(JOB_DEFINITIONS) readonly definitions: JobDefinition[],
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
      this.logger.error('Could not add rows for new jobs', stackOf(err));
    }
  }

  /** Adds a row for each job that doesn't have one yet. A new job first runs right away. */
  async syncJobs() {
    const now = new Date();
    await this.em.fork().upsertMany(
      PlatformJob,
      this.definitions.map((job) => ({
        key: job.key,
        everyMinutes: job.defaultEveryMinutes,
        nextRunAt: now,
        updatedAt: now,
      })),
      { onConflictFields: ['key'], onConflictAction: 'ignore' },
    );
  }

  async beforeApplicationShutdown() {
    await this.whenIdle();
  }

  /** Resolves once the runs this process started have finished. */
  async whenIdle(): Promise<void> {
    await Promise.all([...this.inFlight]);
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async tick() {
    // A slow job can outlast a minute; the next tick waits for it instead of overlapping
    if (!scheduledJobsEnabled() || this.ticking) return;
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
    const started = await this.start(
      job,
      JobRunTriggerEnum.MANUAL,
      new Date(),
      user,
    );
    if (!started) throw new ConflictException('This job is already running');
    return started.run;
  }

  /**
   * Claims the job and records a run, then runs it in the background. Null when the job
   * is already running, or (for a scheduled run) another process got to it first.
   */
  private async start(
    job: JobDefinition,
    trigger: JobRunTriggerEnum,
    now: Date,
    user?: JwtPayload,
  ): Promise<{ run: JobRun; done: Promise<void> } | null> {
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
    try {
      result = await job.run(this.em.fork());
    } catch (err) {
      error = stackOf(err).slice(0, MAX_ERROR_CHARS);
      this.logger.error(`Job ${job.key} failed`, stackOf(err));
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
    } catch (err) {
      // The claim goes stale and is released later
      this.logger.error(
        `Could not save how job ${job.key} ended`,
        stackOf(err),
      );
    }
  }

  /** Ends our claim and schedules the next run everyMinutes after this one. */
  private async release(key: string, claimedAt: Date, finishedAt: Date) {
    const em = this.em.fork();
    const row = await em.findOneOrFail(PlatformJob, { key });
    await em.nativeUpdate(
      PlatformJob,
      { key, runningSince: claimedAt },
      {
        runningSince: null,
        nextRunAt: new Date(
          finishedAt.getTime() + row.everyMinutes * MINUTE_MS,
        ),
      },
    );
  }

  /** Frees jobs whose process stopped mid-run, and marks those runs failed. */
  private async releaseStaleClaims(now: Date) {
    const em = this.em.fork();
    const stale = await em.find(PlatformJob, {
      runningSince: { $lt: new Date(now.getTime() - STALE_CLAIM_MS) },
    });
    for (const row of stale) {
      const released = await em.nativeUpdate(
        PlatformJob,
        { key: row.key, runningSince: row.runningSince },
        { runningSince: null },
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
