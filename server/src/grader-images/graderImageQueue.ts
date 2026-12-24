import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { FailFastQueue } from '../submissions/failFastQueue';
import {
  getQueuePrefix,
  getRedisConnection,
} from '../submissions/redisConnection';
import { stackOf } from '../logging/stackOf';

export const GRADER_IMAGE_QUEUE = 'grader-images';

export type GraderImageJobData =
  | { action: 'build'; tag: string; force: boolean }
  | { action: 'prune'; tags: string[] }
  // Storage page: measure Docker's disk use, or remove dangling images and build cache
  | { action: 'inventory' }
  | { action: 'prune-dangling' };

/** One waiting job per tag (and per rebuild), so saving twice doesn't queue two builds. */
export function buildJobId(tag: string, force: boolean): string {
  return `${force ? 'rebuild' : 'build'}-${tag.replace(/[^a-z0-9]+/gi, '-')}`;
}

/**
 * Queue for setup and grader image builds. The API adds jobs when a config's setup or a
 * step's grader changes; only the worker process (which has the Docker socket) runs them,
 * on their own BullMQ worker so builds don't hold up grading.
 */
@Injectable()
export class GraderImageQueueService implements OnModuleDestroy {
  readonly queue: FailFastQueue<GraderImageJobData>;
  private readonly logger = new Logger(GraderImageQueueService.name);

  constructor() {
    this.queue = new FailFastQueue<GraderImageJobData>(GRADER_IMAGE_QUEUE, {
      connection: { ...getRedisConnection(), enableOfflineQueue: false },
      prefix: getQueuePrefix(),
      defaultJobOptions: { removeOnComplete: true, removeOnFail: true },
    });
    this.queue.on('error', (err) =>
      this.logger.error('Grader image queue error', stackOf(err)),
    );
  }

  async enqueueBuild(tag: string, force = false): Promise<void> {
    await this.queue.add(
      'build',
      { action: 'build', tag, force },
      { jobId: buildJobId(tag, force) },
    );
  }

  async enqueuePrune(tags: string[]): Promise<void> {
    if (tags.length === 0) return;
    await this.queue.add('prune', { action: 'prune', tags });
  }

  /** Measure Docker's disk use for the storage page; one waiting at a time is enough. */
  async enqueueInventory(): Promise<void> {
    await this.queue.add(
      'inventory',
      { action: 'inventory' },
      { jobId: 'inventory' },
    );
  }

  /** Remove dangling images and unused build cache, then measure again. */
  async enqueuePruneDangling(): Promise<void> {
    await this.queue.add(
      'prune-dangling',
      { action: 'prune-dangling' },
      { jobId: 'prune-dangling' },
    );
  }

  async onModuleDestroy() {
    await this.queue.close();
  }
}
