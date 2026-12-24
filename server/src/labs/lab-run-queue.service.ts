import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { FailFastQueue } from '../submissions/failFastQueue';
import {
  getQueuePrefix,
  getRedisConnection,
} from '../submissions/redisConnection';
import { stackOf } from '../logging/stackOf';
import { LAB_RUNS_QUEUE, type LabRunJobData } from './types/LabRunJobData';

/** The playground's own queue, worked by the sandbox process, never the grading worker. */
@Injectable()
export class LabRunQueueService implements OnModuleDestroy {
  readonly queue: FailFastQueue<LabRunJobData>;
  private readonly logger = new Logger(LabRunQueueService.name);

  constructor() {
    this.queue = new FailFastQueue<LabRunJobData>(LAB_RUNS_QUEUE, {
      connection: { ...getRedisConnection(), enableOfflineQueue: false },
      prefix: getQueuePrefix(),
      defaultJobOptions: {
        attempts: 1,
        removeOnComplete: 1000,
        removeOnFail: 1000,
      },
    });
    // Without this listener, a dropped connection crashes the process
    this.queue.on('error', (err) =>
      this.logger.error('Queue error', stackOf(err)),
    );
  }

  async enqueue(data: LabRunJobData): Promise<string | undefined> {
    const job = await this.queue.add('run', data, {
      jobId: `lab-run-${data.runId}`,
    });
    return job.id;
  }

  /**
   * Whether the sandbox process is up to work the queue. When Redis can't say, this is true:
   * queueing a run then fails with its own message.
   */
  hasWorker(): Promise<boolean> {
    return this.queue.getWorkers().then(
      (workers) => workers.length > 0,
      () => true,
    );
  }

  async onModuleDestroy() {
    await this.queue.close();
  }
}
