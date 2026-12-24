import { Module } from '@nestjs/common';
import { AdminUserFeedbackController } from './admin-user-feedback.controller';
import { UserFeedbackController } from './user-feedback.controller';
import { UserFeedbackService } from './user-feedback.service';

/** Feedback about StepLadder. Off unless USER_FEEDBACK_ENABLED=true (userFeedbackEnabled.ts). */
@Module({
  controllers: [UserFeedbackController, AdminUserFeedbackController],
  providers: [UserFeedbackService],
})
export class UserFeedbackModule {}
