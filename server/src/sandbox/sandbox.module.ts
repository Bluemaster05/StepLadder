import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import mikroOrmConfig from '../mikro-orm.config';
import { LogStorageModule } from '../logging/logStorage.module';
import { GraderImageBuilder } from '../grader-images/graderImageBuilder';
import { GraderImageQueueService } from '../grader-images/graderImageQueue';
import { LabRunQueueService } from '../labs/lab-run-queue.service';
import { LabRunWorker } from './lab-run.worker';

/**
 * Everything the sandbox process needs: the grading playground's runs. Like the grading
 * worker it holds the Docker socket and has no HTTP API of its own. Started by
 * src/sandbox.ts.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    MikroOrmModule.forRoot(mikroOrmConfig),
    LogStorageModule,
  ],
  providers: [
    LabRunWorker,
    // Looks up queued jobs when recovering orphaned runs at startup
    LabRunQueueService,
    // Finds or builds a run's image; builds a waiting run needs are queued for the worker
    GraderImageBuilder,
    GraderImageQueueService,
  ],
})
export class SandboxModule {}
