import { Module } from '@nestjs/common';
import { AdminJobsController } from './adminJobs.controller';
import { AdminJobsService } from './adminJobs.service';
import { JobRunner } from './jobRunner.service';
import { JOB_DEFINITIONS, JobDefinition } from './jobDefinition';
import { PruneOldLogsJob } from './definitions/pruneOldLogs.job';

// Every platform job. A new job only needs adding here
const JOBS = [PruneOldLogsJob];

/**
 * Platform jobs: background work the API runs on a schedule, and the admin endpoints
 * for them. AppModule registers ScheduleModule, which drives JobRunner's tick.
 */
@Module({
  controllers: [AdminJobsController],
  providers: [
    ...JOBS,
    {
      provide: JOB_DEFINITIONS,
      useFactory: (...jobs: JobDefinition[]) => jobs,
      inject: JOBS,
    },
    JobRunner,
    AdminJobsService,
  ],
})
export class JobsModule {}
