import { Module } from '@nestjs/common';
import { StepCompletionService } from '../submissions/step-completion.service';
import { StudentOverridesController } from './student-overrides.controller';
import { StudentOverridesService } from './student-overrides.service';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [NotificationsModule],
  controllers: [StudentOverridesController],
  providers: [StudentOverridesService, StepCompletionService],
})
export class StudentOverridesModule {}
