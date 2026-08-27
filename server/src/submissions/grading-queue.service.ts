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
            },
        });
    }

    async onModuleDestroy() {
        await this.queue.close();
    }
}