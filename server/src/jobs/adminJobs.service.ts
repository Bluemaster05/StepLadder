import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { PlatformJob } from './entities/platform-job.entity';
import { JobRun } from './entities/job-run.entity';
import { JobDefinition } from './jobDefinition';
import { JobRunner } from './jobRunner.service';
import {
  JobRunDto,
  JobRunListResponseDto,
  JobRunsQueryDto,
  PlatformJobDto,
  UpdatePlatformJobDto,
} from './dto/jobs.dto';

const DEFAULT_PAGE_SIZE = 20;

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
    await this.runner.ensureJobRows();
    const em = this.em.fork();
    const row = await em.findOneOrFail(PlatformJob, { key });
    if (dto.enabled !== undefined && dto.enabled !== row.enabled) {
      await em.nativeUpdate(PlatformJob, { key }, { enabled: dto.enabled });
    }
    if (
      dto.everyMinutes !== undefined &&
      dto.everyMinutes !== row.everyMinutes
    ) {
      // One statement, so a run finishing meanwhile can't be overwritten with an older
      // next run. Counts from the last run, so shortening an overdue schedule runs it on
      // the next check. While it runs, finishing the run sets the next run instead
      await em.execute(
        `update "platform_job" set "every_minutes" = ?, "updated_at" = now(),
          "next_run_at" = case when "running_since" is null
            then coalesce((select max("finished_at") from "job_run" where "job_key" = ?), now())
              + ? * interval '1 minute'
            else "next_run_at" end
          where "key" = ?`,
        [dto.everyMinutes, key, dto.everyMinutes, key],
      );
    }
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
      nextRunAt: current.nextRunAt,
      runningSince: current.runningSince ?? null,
      lastRun: lastRun ? toJobRunDto(lastRun) : null,
    };
  }
}
