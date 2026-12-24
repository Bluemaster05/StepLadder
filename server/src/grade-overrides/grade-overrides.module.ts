import { Module } from '@nestjs/common';
import { StepCompletionService } from '../submissions/step-completion.service';
import { GradeOverridesController } from './grade-overrides.controller';
import { GradeOverridesService } from './grade-overrides.service';

@Module({
  controllers: [GradeOverridesController],
  providers: [GradeOverridesService, StepCompletionService],
})
export class GradeOverridesModule {}
