import { Module } from '@nestjs/common';
import { StepCompletionService } from '../submissions/step-completion.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { GradeOverridesController } from './grade-overrides.controller';
import { GradeOverridesService } from './grade-overrides.service';

@Module({
  imports: [NotificationsModule],
  controllers: [GradeOverridesController],
  providers: [GradeOverridesService, StepCompletionService],
})
export class GradeOverridesModule {}
