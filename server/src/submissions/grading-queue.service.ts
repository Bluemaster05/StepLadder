import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { GradingJobData } from './types/GradingJobData';
import { getQueuePrefix, getRedisConnection } from './redisConnection';

@Injectable()
export class GradingQueueService implements OnModuleDestroy {
  readonly queue: Queue<GradingJobData>;

  constructor() {
    this.queue = new Queue<GradingJobData>('grading', {
      connection: {
        ...getRedisConnection(),
        // Fail fast when Redis is down so create() can roll back instead of hanging
        enableOfflineQueue: false,
      },
      prefix: getQueuePrefix(),
    });

    // Without this listener, a dropped connection (e.g. ECONNRESET) crashes the process
    this.queue.on('error', (err) => console.error('Queue error:', err));
  }

  async onModuleDestroy() {
    await this.queue.close();
  }
}
