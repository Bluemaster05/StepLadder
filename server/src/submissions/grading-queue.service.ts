import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { GradingJobData } from './types/GradingJobData';

@Injectable()
export class GradingQueueService implements OnModuleDestroy {
    readonly queue: Queue<GradingJobData>;

    constructor() {
        this.queue = new Queue<GradingJobData>('grading', {
            connection: {
                host: 'localhost',
                port: process.env.REDIS_PORT ? parseInt(process.env.REDIS_PORT) : 6379,
                maxRetriesPerRequest: null,
                retryStrategy: (times: number) => Math.min(times * 50, 2000),
            },
        });

        // Without this listener, a dropped connection (e.g. ECONNRESET) crashes the process
        this.queue.on('error', (err) => console.error('Queue error:', err));
    }

    async onModuleDestroy() {
        await this.queue.close();
    }
}