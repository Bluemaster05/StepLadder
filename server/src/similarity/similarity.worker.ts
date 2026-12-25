import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { Worker } from 'bullmq';
import { stackOf } from '../logging/stackOf';
import {
  getQueuePrefix,
  getRedisConnection,
} from '../submissions/redisConnection';
import {
  SIMILARITY_QUEUE,
  type SimilarityJobData,
} from './similarity-queue.service';
import { SimilarityScanner } from './similarity-scanner.service';

/**
 * Runs similarity scans in the worker process, one at a time and apart from the grading
 * queue. Scans share the process with grading, so they give way often (see TimeSlicer).
 */
@Injectable()
export class SimilarityWorker implements OnModuleInit, OnModuleDestroy {
  private worker?: Worker<SimilarityJobData>;
  private readonly logger = new Logger(SimilarityWorker.name);

  constructor(
    private readonly entityManager: EntityManager,
    private readonly scanner: SimilarityScanner,
  ) {}

  onModuleInit() {
    this.worker = new Worker<SimilarityJobData>(
      SIMILARITY_QUEUE,
      async ({ data }) => {
        await this.scanner.scan(
          this.entityManager.fork(),
          data.stepId,
          data.force,
        );
      },
      {
        connection: getRedisConnection(),
        prefix: getQueuePrefix(),
        concurrency: 1,
        // Renewed while a scan runs; generous, in case the whole machine is busy
        lockDuration: 60_000,
      },
    );
    this.worker.on('error', (err) =>
      this.logger.error('Similarity worker error', stackOf(err)),
    );
    this.worker.on('failed', (job, err) =>
      this.logger.error(
        `Similarity scan of step ${job?.data.stepId ?? '?'} failed`,
        stackOf(err),
      ),
    );
  }

  async onModuleDestroy() {
    await this.worker?.close();
  }
}
