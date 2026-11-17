import { Module } from '@nestjs/common';
import { GraderConfigsModule } from '../grader-configs/grader-configs.module';
import { LabsController } from './labs.controller';
import { LabsService } from './labs.service';
import { LabRunQueueService } from './lab-run-queue.service';

/** The grading playground's API. Runs happen in the sandbox process (src/sandbox.ts). */
@Module({
  imports: [GraderConfigsModule],
  controllers: [LabsController],
  providers: [LabsService, LabRunQueueService],
})
export class LabsModule {}
