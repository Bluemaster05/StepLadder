import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import mikroOrmConfig from './mikro-orm.config';
import { GradingWorker } from './submissions/grading-worker.service';
import { GradingQueueService } from './submissions/grading-queue.service';
import { StepCompletionService } from './submissions/step-completion.service';
import { MailService } from './mail/mail.service';
import { NotificationsService } from './notifications/notifications.service';
import { LogStorageModule } from './logging/logStorage.module';
import { GraderImageBuilder } from './grader-images/graderImageBuilder';
import { GraderImageQueueService } from './grader-images/graderImageQueue';
import { GraderImageWorker } from './grader-images/graderImageWorker';
import { DockerStorageService } from './grader-images/dockerStorage.service';

/**
 * Everything the grading worker process needs, and nothing else: no HTTP server,
 * controllers, auth or other feature modules. Started by src/worker.ts.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    MikroOrmModule.forRoot(mikroOrmConfig),
    LogStorageModule,
  ],
  providers: [
    GradingWorker,
    // Only used to look up queued jobs when recovering orphaned submissions at startup
    GradingQueueService,
    StepCompletionService,
    // Queue the "fully graded" email. Not MailModule: only the API process sends
    MailService,
    NotificationsService,
    // Setup and grader images: built for runs and from the grader-images queue (the
    // builder queues builds a waiting run needs)
    GraderImageBuilder,
    GraderImageQueueService,
    GraderImageWorker,
    // Docker's disk use for the storage page, and dangling image cleanup
    DockerStorageService,
  ],
})
export class GradingWorkerModule {}
