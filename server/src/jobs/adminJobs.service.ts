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

const MINUTE_MS = 60 * 1000;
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
    const em = this.em.fork();
    const jobs: PlatformJobDto[] = [];
    for (const job of this.runner.definitions) {
      jobs.push(await this.toDto(em, job));
    }
    return jobs;
  }

  find(key: string): Promise<PlatformJobDto> {
    return this.toDto(this.em.fork(), this.runner.definition(key));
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
    const em = this.em.fork();
    const row = await em.findOneOrFail(PlatformJob, { key });
    if (dto.enabled !== undefined) row.enabled = dto.enabled;
    if (
      dto.everyMinutes !== undefined &&
      dto.everyMinutes !== row.everyMinutes
    ) {
      row.everyMinutes = dto.everyMinutes;
      // Count from the last run, so shortening an overdue schedule runs it on the next check
      const last = await em.findOne(
        JobRun,
        { jobKey: key, finishedAt: { $ne: null } },
        { orderBy: { finishedAt: 'desc' } },
      );
      const from = last?.finishedAt ?? new Date();
      row.nextRunAt = new Date(from.getTime() + dto.everyMinutes * MINUTE_MS);
    }
    await em.flush();
    return this.toDto(em, job, row);
  }

  runNow(key: string, user: JwtPayload): Promise<JobRun> {
    return this.runner.runNow(key, user);
  }

  private async toDto(
    em: EntityManager,
    job: JobDefinition,
    row?: PlatformJob,
  ): Promise<PlatformJobDto> {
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
