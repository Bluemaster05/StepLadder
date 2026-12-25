import { Module } from '@nestjs/common';
import { SimilarityQueueService } from './similarity-queue.service';

/** Only the queue, for modules that say when a step needs a scan. */
@Module({
  providers: [SimilarityQueueService],
  exports: [SimilarityQueueService],
})
export class SimilarityQueueModule {}
