import { Module } from '@nestjs/common';
import { GraderImagesController } from './grader-images.controller';
import { GraderImageBuildsService } from './grader-image-builds.service';
import { GraderImageQueueService } from './graderImageQueue';

/**
 * Setup and grader images on the API side: planning and queueing builds, and reading
 * them. The worker process builds them (see GradingWorkerModule).
 */
@Module({
  controllers: [GraderImagesController],
  providers: [GraderImageBuildsService, GraderImageQueueService],
  exports: [GraderImageBuildsService, GraderImageQueueService],
})
export class GraderImagesModule {}
