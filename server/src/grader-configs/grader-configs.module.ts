import { Module } from '@nestjs/common';
import { GraderConfigsController } from './grader-configs.controller';
import { GradingCoreController } from './grading-core.controller';
import { GraderConfigsService } from './grader-configs.service';
import { GraderImagesModule } from '../grader-images/grader-images.module';

@Module({
  imports: [GraderImagesModule],
  controllers: [GraderConfigsController, GradingCoreController],
  providers: [GraderConfigsService],
  exports: [GraderConfigsService],
})
export class GraderConfigsModule {}
