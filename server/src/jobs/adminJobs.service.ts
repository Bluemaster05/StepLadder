import { BadRequestException, Injectable } from '@nestjs/common';
import { LockMode } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { PlatformJob } from './entities/platform-job.entity';
import { JobRun } from './entities/job-run.entity';
import { JobDefinition } from './jobDefinition';
import { JobRunner } from './jobRunner.service';
import { cronScheduleError, nextRunAfter, upcomingRuns } from './schedule';
import {
  JobRunDto,
  JobRunListResponseDto,
  JobRunsQueryDto,
  PlatformJobDto,
  UpdatePlatformJobDto,
} from './dto/jobs.dto';

const DEFAULT_PAGE_SIZE = 20;
// How many upcoming runs a job shows
const UPCOMING_RUNS = 3;

export function toJobRunDto(run: JobRun): JobRunDto {
  return {
    id: run.id,
    jobKey: run.jobKey,
    trigger: run.trigger,
    status: run.status,
    triggeredByEmail: run.triggeredByEmail ?? null,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt ?? null,
    result: run.result ?? null,
    error: run.error ?? null,
    processId: run.processId,
  };
}

/** Platform jobs and their runs, for platform admins. */
@Injectable()
export class AdminJobsService {
  constructor(
    private readonly em: EntityManager,
    private readonly runner: JobRunner,
  ) {}

  async list(): Promise<PlatformJobDto[]> {
    await this.runner.ensureJobRows();
    const rows = await this.em.fork().find(PlatformJob, {
      key: { $in: this.runner.definitions.map((job) => job.key) },
    });
    const rowByKey = new Map(rows.map((row) => [row.key, row]));
    // Each lookup is a single indexed query, so they run side by side
    return Promise.all(
      this.runner.definitions.map((job) =>
        this.toDto(job, rowByKey.get(job.key)),
      ),
    );
  }

  async find(key: string): Promise<PlatformJobDto> {
    const job = this.runner.definition(key);
    await this.runner.ensureJobRows();
    return this.toDto(job);
  }

  async runs(
    key: string,
    query: JobRunsQueryDto,
  ): Promise<JobRunListResponseDto> {
    this.runner.definition(key);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? DEFAULT_PAGE_SIZE;
    const [runs, total] = await this.em.fork().findAndCount(
      JobRun,
      { jobKey: key },
      {
        orderBy: { id: 'desc' },
        limit: pageSize,
        offset: (page - 1) * pageSize,
      },
    );
    return {
      items: runs.map(toJobRunDto),
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async update(
    key: string,
    dto: UpdatePlatformJobDto,
  ): Promise<PlatformJobDto> {
    const job = this.runner.definition(key);
    if (dto.everyMinutes !== undefined && dto.cron !== undefined) {
      throw new BadRequestException('Send everyMinutes or cron, not both.');
    }
    if (dto.timezone !== undefined && dto.cron === undefined) {
      throw new BadRequestException(
        'A timezone is only used with a cron schedule.',
      );
    }
    const cron = dto.cron?.trim().replace(/\s+/g, ' ');
    const timezone = dto.timezone ?? 'UTC';
    if (cron !== undefined) {
      const error = cronScheduleError(cron, timezone);
      if (error) throw new BadRequestException(error);
    }

    await this.runner.ensureJobRows();
    await this.em.fork().transactional(async (em) => {
      // Locked, so a run that finishes meanwhile waits and then counts from the new schedule
      const row = await em.findOneOrFail(
        PlatformJob,
        { key },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      );
      const wasEnabled = row.enabled;
      const before = `${row.everyMinutes} ${row.cron} ${row.timezone}`;
      if (dto.enabled !== undefined) row.enabled = dto.enabled;
      if (dto.everyMinutes !== undefined) {
        row.everyMinutes = dto.everyMinutes;
        row.cron = null;
        row.timezone = null;
      }
      if (cron !== undefined) {
        row.cron = cron;
        row.timezone = timezone;
      }
      const scheduleChanged =
        before !== `${row.everyMinutes} ${row.cron} ${row.timezone}`;
      // A cron job turned back on waits for its next time instead of catching up
      const cronResumed = Boolean(row.cron) && row.enabled && !wasEnabled;
      // While it runs, finishing the run sets the next run from the new schedule
      if ((scheduleChanged || cronResumed) && !row.runningSince) {
        if (row.cron) {
          row.nextRunAt = nextRunAfter(row, new Date());
        } else {
          // Counts from the last run, so shortening an overdue schedule runs it on the next check
          const last = await em.findOne(
            JobRun,
            { jobKey: key, finishedAt: { $ne: null } },
            { orderBy: { finishedAt: 'desc' } },
          );
          row.nextRunAt = nextRunAfter(row, last?.finishedAt ?? new Date());
        }
      }
    });
    return this.toDto(job);
  }

  runNow(key: string, user: JwtPayload): Promise<JobRun> {
    return this.runner.runNow(key, user);
  }

  private async toDto(
    job: JobDefinition,
    row?: PlatformJob,
  ): Promise<PlatformJobDto> {
    const em = this.em.fork();
    const current =
      row ?? (await em.findOneOrFail(PlatformJob, { key: job.key }));
    const lastRun = await em.findOne(
      JobRun,
      { jobKey: job.key },
      { orderBy: { id: 'desc' } },
    );
    return {
      key: job.key,
      name: job.name,
      description: job.description,
      enabled: current.enabled,
      everyMinutes: current.everyMinutes,
      defaultEveryMinutes: job.defaultEveryMinutes,
      cron: current.cron ?? null,
      timezone: current.timezone ?? null,
      nextRunAt: current.nextRunAt,
      upcomingRuns: current.enabled
        ? upcomingRuns(current, current.nextRunAt, UPCOMING_RUNS)
        : [],
      runningSince: current.runningSince ?? null,
      lastRun: lastRun ? toJobRunDto(lastRun) : null,
    };
  }
}
