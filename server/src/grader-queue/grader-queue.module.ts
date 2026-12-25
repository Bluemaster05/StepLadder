import { Module } from '@nestjs/common';
import { StepsModule } from '../steps/steps.module';
import { GraderQueueController } from './grader-queue.controller';
import { GraderQueueService } from './grader-queue.service';

@Module({
  imports: [StepsModule],
  controllers: [GraderQueueController],
  providers: [GraderQueueService],
  exports: [GraderQueueService],
})
export class GraderQueueModule {}
