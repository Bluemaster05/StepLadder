import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { FailFastQueue } from './failFastQueue';
import { GradingJobData } from './types/GradingJobData';
import { getQueuePrefix, getRedisConnection } from './redisConnection';
import { stackOf } from '../logging/stackOf';

@Injectable()
export class GradingQueueService implements OnModuleDestroy {
  readonly queue: FailFastQueue<GradingJobData>;
  private readonly logger = new Logger(GradingQueueService.name);

  constructor() {
    this.queue = new FailFastQueue<GradingJobData>('grading', {
      connection: {
        ...getRedisConnection(),
        // Fail fast when Redis is down so create() can roll back instead of hanging
        enableOfflineQueue: false,
      },
      prefix: getQueuePrefix(),
    });

    // Without this listener, a dropped connection (e.g. ECONNRESET) crashes the process
    this.queue.on('error', (err) =>
      this.logger.error('Queue error', stackOf(err)),
    );
  }

  async onModuleDestroy() {
    await this.queue.close();
  }
}
