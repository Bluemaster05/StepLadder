import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/core';
import { getPlatformSettings } from '../../grader-configs/graderConfigStore';
import { AppLog } from '../../logging/entities/app-log.entity';
import { RequestLog } from '../../logging/entities/request-log.entity';
import { RequestTiming } from '../../performance/entities/request-timing.entity';
import { ServerSample } from '../../performance/entities/server-sample.entity';
import { JobRun } from '../entities/job-run.entity';
import { AgentToolCall } from '../../agent-access/entities/agent-tool-call.entity';
import { JobRunStatusEnum } from '../enums/jobRunStatus.enum';
import { JobDefinition } from '../jobDefinition';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Deletes app logs, request log rows, performance data, job runs and agent calls older than the platform's log retention. */
@Injectable()
export class PruneOldLogsJob implements JobDefinition {
  readonly key = 'prune-old-logs';
  readonly name = 'Delete old logs';
  readonly description =
    'Deletes app logs, request log rows, performance data, job runs and coding agent calls older than the log retention set on the Logs page.';
  readonly defaultEveryMinutes = 6 * 60;

  async run(em: EntityManager, now = new Date()) {
    const { logRetentionDays } = await getPlatformSettings(em);
    const cutoff = new Date(now.getTime() - logRetentionDays * DAY_MS);
    const appLogs = await em.nativeDelete(AppLog, {
      createdAt: { $lt: cutoff },
    });
    const requestLogs = await em.nativeDelete(RequestLog, {
      createdAt: { $lt: cutoff },
    });
    const requestTimings = await em.nativeDelete(RequestTiming, {
      createdAt: { $lt: cutoff },
    });
    const serverSamples = await em.nativeDelete(ServerSample, {
      createdAt: { $lt: cutoff },
    });
    const jobRuns = await em.nativeDelete(JobRun, {
      startedAt: { $lt: cutoff },
      status: { $ne: JobRunStatusEnum.RUNNING },
    });
    const agentCalls = await em.nativeDelete(AgentToolCall, {
      createdAt: { $lt: cutoff },
    });
    return {
      appLogs,
      requestLogs,
      requestTimings,
      serverSamples,
      jobRuns,
      agentCalls,
    };
  }
}
