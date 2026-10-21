import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { EntityManager } from '@mikro-orm/postgresql';
import {
  getQueuePrefix,
  getRedisConnection,
} from '../submissions/redisConnection';
import { pruneOldLogs } from './logRetention';
import { stackOf } from './stackOf';

const QUEUE_NAME = 'log-retention';
const PRUNE_EVERY_MS = 6 * 60 * 60 * 1000;

/**
 * Deletes old logs on a schedule. Runs in the grading worker process; the schedule
 * lives in Redis, so with several workers only one of them prunes each time.
 */
@Injectable()
export class LogRetentionService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(LogRetentionService.name);
  private queue?: Queue;
  private worker?: Worker;

  constructor(private readonly em: EntityManager) {}

  async onApplicationBootstrap() {
    const connection = getRedisConnection();
    const prefix = getQueuePrefix();
    this.queue = new Queue(QUEUE_NAME, { connection, prefix });
    this.queue.on('error', (err) =>
      this.logger.error('Log retention queue error', stackOf(err)),
    );
    this.worker = new Worker(
      QUEUE_NAME,
      async () => {
        const deleted = await pruneOldLogs(this.em.fork());
        if (deleted.appLogs > 0 || deleted.requestLogs > 0) {
          this.logger.log(
            `Deleted ${deleted.appLogs} old logs and ${deleted.requestLogs} old request log rows`,
          );
        }
      },
      { connection, prefix },
    );
    this.worker.on('error', (err) =>
      this.logger.error('Log retention worker error', stackOf(err)),
    );
    this.worker.on('failed', (_job, err) =>
      this.logger.error('Could not delete old logs', stackOf(err)),
    );
    // Runs once now, then every PRUNE_EVERY_MS
    await this.queue.upsertJobScheduler(
      'prune-old-logs',
      { every: PRUNE_EVERY_MS },
      { name: 'prune-old-logs' },
    );
  }

  async onModuleDestroy() {
    await this.worker?.close();
    await this.queue?.close();
  }
}
