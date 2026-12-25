import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { stackOf } from '../logging/stackOf';
import { FailFastQueue } from '../submissions/failFastQueue';
import {
  getQueuePrefix,
  getRedisConnection,
} from '../submissions/redisConnection';

export const SIMILARITY_QUEUE = 'similarity';

export interface SimilarityJobData {
  stepId: number;
  /** Compare again even when nothing changed. */
  force: boolean;
}

/** A step is scanned at most once in this long, however many students submit. */
export const SCAN_INTERVAL_MS = 30_000;
// Longer than a request waits for Redis, so a job is always added before its scan starts
const SCAN_MARGIN_MS = 3_000;
/** Pressing "check now" again within this long adds nothing. */
const REQUESTED_INTERVAL_MS = 5_000;

/**
 * Every change to a step within the same interval gets the same job, which runs once the
 * interval is over. So a rush before a deadline is a scan every 30 seconds and not one per
 * submission, and work handed in while a scan runs always has a later one coming.
 */
export function scanJob(stepId: number, now: number) {
  const interval = Math.floor(now / SCAN_INTERVAL_MS);
  return {
    jobId: `scan-${stepId}-${interval}`,
    delay: (interval + 1) * SCAN_INTERVAL_MS + SCAN_MARGIN_MS - now,
  };
}

/** Queue for similarity scans. The API and the grading worker add them; the worker runs them. */
@Injectable()
export class SimilarityQueueService implements OnModuleDestroy {
  readonly queue: FailFastQueue<SimilarityJobData>;
  private readonly logger = new Logger(SimilarityQueueService.name);

  constructor() {
    this.queue = new FailFastQueue<SimilarityJobData>(SIMILARITY_QUEUE, {
      connection: { ...getRedisConnection(), enableOfflineQueue: false },
      prefix: getQueuePrefix(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 10_000 },
        removeOnComplete: true,
        removeOnFail: true,
      },
    });
    this.queue.on('error', (err) =>
      this.logger.error('Similarity queue error', stackOf(err)),
    );
  }

  /**
   * Has the step scanned soon. Doesn't wait and never throws: a student's submission must not
   * be slowed down or refused because of this, and the next one queues a scan again.
   */
  queueScan(stepId: number): void {
    this.queue
      .add('scan', { stepId, force: false }, scanJob(stepId, Date.now()))
      .catch((err: unknown) =>
        this.logger.warn(
          `Could not queue a similarity scan of step ${stepId}: ${err instanceof Error ? err.message : String(err)}`,
        ),
      );
  }

  /** Has the step scanned right away, for staff who asked for it. Throws if it can't be queued. */
  async requestScan(stepId: number): Promise<void> {
    const interval = Math.floor(Date.now() / REQUESTED_INTERVAL_MS);
    await this.queue.add(
      'scan',
      { stepId, force: true },
      { jobId: `scan-now-${stepId}-${interval}` },
    );
  }

  async onModuleDestroy() {
    await this.queue.close();
  }
}
