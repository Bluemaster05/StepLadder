import { Module } from '@nestjs/common';
import { AdminJobsController } from './adminJobs.controller';
import { AdminJobsService } from './adminJobs.service';
import { JobRunner } from './jobRunner.service';
import { JOB_DEFINITIONS, JobDefinition } from './jobDefinition';
import { PruneOldLogsJob } from './definitions/pruneOldLogs.job';
import { PruneExpiredSessionsJob } from './definitions/pruneExpiredSessions.job';
import { PruneGraderImagesJob } from './definitions/pruneGraderImages.job';
import { PruneDanglingImagesJob } from './definitions/pruneDanglingImages.job';
import { PruneDockerImageTarballsJob } from './definitions/pruneDockerImageTarballs.job';
import { PruneArchivedSubmissionFilesJob } from './definitions/pruneArchivedSubmissionFiles.job';
import { MeasureStorageJob } from './definitions/measureStorage.job';
import { GraderImagesModule } from '../grader-images/grader-images.module';
import { StorageModule } from '../storage/storage.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { SendDueRemindersJob } from '../notifications/jobs/sendDueReminders.job';
import { AnnounceAssignmentsJob } from '../notifications/jobs/announceAssignments.job';
import { PruneNotificationsJob } from '../notifications/jobs/pruneNotifications.job';
import { SendGradingDigestJob } from '../notifications/jobs/sendGradingDigest.job';

// Every platform job. A new job only needs adding here
const JOBS = [
  PruneOldLogsJob,
  PruneExpiredSessionsJob,
  PruneGraderImagesJob,
  PruneDanglingImagesJob,
  PruneDockerImageTarballsJob,
  PruneArchivedSubmissionFilesJob,
  MeasureStorageJob,
  SendDueRemindersJob,
  SendGradingDigestJob,
  AnnounceAssignmentsJob,
  PruneNotificationsJob,
];

/**
 * Platform jobs: background work the API runs on a schedule, and the admin endpoints
 * for them. AppModule registers ScheduleModule, which drives JobRunner's tick.
 */
@Module({
  imports: [GraderImagesModule, StorageModule, NotificationsModule],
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
