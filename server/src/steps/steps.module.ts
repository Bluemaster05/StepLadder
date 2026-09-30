import { Module } from '@nestjs/common';
import { StepsService } from './steps.service';
import { StepsController } from './steps.controller';
import { GradingTypeModule } from '../grading-type/grading-type.module';
import { SubmissionTypeModule } from '../submission-type/submission-type.module';
import { StepsGradingStorageService } from './steps-grading-storage.service';
import { AssignmentsModule } from '../assignments/assignments.module';
import { GraderConfigsModule } from '../grader-configs/grader-configs.module';

@Module({
  imports: [
    GradingTypeModule,
    SubmissionTypeModule,
    AssignmentsModule,
    GraderConfigsModule,
  ],
  controllers: [StepsController],
  providers: [StepsService, StepsGradingStorageService],
  exports: [StepsService, StepsGradingStorageService],
})
export class StepsModule {}
