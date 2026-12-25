import { Module } from '@nestjs/common';
import { SubmissionsService } from './submissions.service';
import { SubmissionsController } from './submissions.controller';
import { StepsModule } from '../steps/steps.module';
import { UsersModule } from '../users/users.module';
import { SubmissionStorageService } from './submission-storage.service';
import { SolutionService } from './solution.service';
import { CoursesModule } from '../courses/courses.module';
import { StepCompletionService } from './step-completion.service';
import { GradingQueueService } from './grading-queue.service';
import { AssignmentsModule } from '../assignments/assignments.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { SimilarityQueueModule } from '../similarity/similarity-queue.module';

@Module({
  imports: [
    UsersModule,
    StepsModule,
    CoursesModule,
    AssignmentsModule,
    NotificationsModule,
    SimilarityQueueModule,
  ],
  controllers: [SubmissionsController],
  providers: [
    SubmissionsService,
    SubmissionStorageService,
    SolutionService,
    StepCompletionService,
    // Only adds jobs. The worker that runs them is a separate process (src/worker.ts).
    GradingQueueService,
  ],
  exports: [SubmissionsService, GradingQueueService],
})
export class SubmissionsModule {}
