import { Module } from '@nestjs/common';
import { AdminJobsController } from './adminJobs.controller';
import { AdminJobsService } from './adminJobs.service';
import { JobRunner } from './jobRunner.service';
import { JOB_DEFINITIONS, JobDefinition } from './jobDefinition';
import { PruneOldLogsJob } from './definitions/pruneOldLogs.job';
import { PruneGraderImagesJob } from './definitions/pruneGraderImages.job';
import { PruneDanglingImagesJob } from './definitions/pruneDanglingImages.job';
import { PruneDockerImageTarballsJob } from './definitions/pruneDockerImageTarballs.job';
import { MeasureStorageJob } from './definitions/measureStorage.job';
import { GraderImagesModule } from '../grader-images/grader-images.module';
import { StorageModule } from '../storage/storage.module';

// Every platform job. A new job only needs adding here
const JOBS = [
  PruneOldLogsJob,
  PruneGraderImagesJob,
  PruneDanglingImagesJob,
  PruneDockerImageTarballsJob,
  MeasureStorageJob,
];

/**
 * Platform jobs: background work the API runs on a schedule, and the admin endpoints
 * for them. AppModule registers ScheduleModule, which drives JobRunner's tick.
 */
@Module({
  imports: [GraderImagesModule, StorageModule],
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
