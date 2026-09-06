import { Module } from '@nestjs/common';
import { SubmissionsService } from './submissions.service';
import { SubmissionsController } from './submissions.controller';
import { StepsModule } from '../steps/steps.module';
import { UsersModule } from '../users/users.module';
import { SubmissionStorageService } from './submission-storage.service';
import { SolutionService } from './solution.service';
import { CoursesModule } from '../courses/courses.module';
import { GradingWorker } from './grading-worker.service';
import { GradingQueueService } from './grading-queue.service';
import { AssignmentsModule } from '../assignments/assignments.module';

@Module({
  imports: [UsersModule, StepsModule, CoursesModule, AssignmentsModule],
  controllers: [SubmissionsController],
  providers: [
    SubmissionsService,
    SubmissionStorageService,
    SolutionService,
    GradingWorker,
    GradingQueueService,
  ],
  exports: [SubmissionsService],
})
export class SubmissionsModule {}
