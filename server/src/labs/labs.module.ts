import { Module } from '@nestjs/common';
import { GraderConfigsModule } from '../grader-configs/grader-configs.module';
import { LabsController } from './labs.controller';
import { LabsService } from './labs.service';
import { LabRunQueueService } from './lab-run-queue.service';
import { SandboxSessionsController } from './sandbox-sessions.controller';
import { SandboxSessionsService } from './sandbox-sessions.service';
import { SandboxClient } from './sandboxClient';
import { SandboxShellProxy } from './sandboxShellProxy';

/**
 * The grading playground's API. Runs and shell sessions happen in the sandbox process
 * (src/sandbox.ts); shells reach it through SandboxShellProxy.
 */
@Module({
  imports: [GraderConfigsModule],
  controllers: [LabsController, SandboxSessionsController],
  providers: [
    LabsService,
    LabRunQueueService,
    SandboxSessionsService,
    SandboxClient,
    SandboxShellProxy,
  ],
  // The agent endpoints (MCP server) drive the playground through the same services
  exports: [LabsService, SandboxSessionsService, SandboxClient],
})
export class LabsModule {}
