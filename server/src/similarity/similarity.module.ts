import { Module } from '@nestjs/common';
import { SimilarityQueueModule } from './similarity-queue.module';
import { SimilarityController } from './similarity.controller';
import { SimilarityService } from './similarity.service';

/** The API side. Scans run in the grading worker process (see GradingWorkerModule). */
@Module({
  imports: [SimilarityQueueModule],
  controllers: [SimilarityController],
  providers: [SimilarityService],
})
export class SimilarityModule {}
