import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import mikroOrmConfig from '../mikro-orm.config';
import { LogStorageModule } from '../logging/logStorage.module';
import { GraderImageBuilder } from '../grader-images/graderImageBuilder';
import { GraderImageQueueService } from '../grader-images/graderImageQueue';
import { LabRunQueueService } from '../labs/lab-run-queue.service';
import { LabRunWorker } from './lab-run.worker';
import { SessionManager } from './session-manager.service';
import { SandboxServer } from './sandbox-server.service';

/**
 * Everything the sandbox process needs: the grading playground's runs and shell sessions.
 * Like the grading worker it holds the Docker socket. Its only server is an internal one
 * the API calls with signed tickets (SandboxServer). Started by src/sandbox.ts.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    MikroOrmModule.forRoot(mikroOrmConfig),
    LogStorageModule,
  ],
  providers: [
    LabRunWorker,
    SessionManager,
    SandboxServer,
    // Looks up queued jobs when recovering orphaned runs at startup
    LabRunQueueService,
    // Finds or builds a run's image; builds a waiting run needs are queued for the worker
    GraderImageBuilder,
    GraderImageQueueService,
  ],
})
export class SandboxModule {}
