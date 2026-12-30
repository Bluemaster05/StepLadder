import { Module } from '@nestjs/common';
import { SubmissionsModule } from '../submissions/submissions.module';
import { GradingRunsController } from './grading-runs.controller';
import { GradingRunsService } from './grading-runs.service';
import { LiveGradingController } from './live-grading.controller';
import { LiveGradingService } from './live-grading.service';

@Module({
  imports: [SubmissionsModule],
  controllers: [GradingRunsController, LiveGradingController],
  providers: [GradingRunsService, LiveGradingService],
  exports: [GradingRunsService],
})
export class GradingRunsModule {}
