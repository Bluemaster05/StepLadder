import { Module } from '@nestjs/common';
import { SubmissionsModule } from '../submissions/submissions.module';
import { GradingRunsController } from './grading-runs.controller';
import { GradingRunsService } from './grading-runs.service';

@Module({
  imports: [SubmissionsModule],
  controllers: [GradingRunsController],
  providers: [GradingRunsService],
  exports: [GradingRunsService],
})
export class GradingRunsModule {}
