import { Queue } from 'bullmq';
import { REDIS_TIMEOUT_MS, withRedisTimeout } from './redisConnection';

/**
 * A queue for the API, whose calls fail within seconds when Redis is down.
 * enableOfflineQueue: false only does that once connected: until the first connection
 * BullMQ waits forever, which would hang every request that uses the queue.
 */
export class FailFastQueue<T> extends Queue<T, unknown, string, T, unknown> {
  // Waiting for the connection first, rather than timing the call itself out, means a job
  // reported as not queued can't be queued later when Redis comes back
  private connected() {
    return withRedisTimeout(this.waitUntilReady());
  }

  override async add(
    ...args: Parameters<Queue<T, unknown, string, T, unknown>['add']>
  ) {
    await this.connected();
    return super.add(...args);
  }

  override async addBulk(
    ...args: Parameters<Queue<T, unknown, string, T, unknown>['addBulk']>
  ) {
    await this.connected();
    return super.addBulk(...args);
  }

  override getWorkers() {
    return withRedisTimeout(super.getWorkers());
  }

  /** Whether Redis answers right now. */
  isReachable(timeoutMs = REDIS_TIMEOUT_MS): Promise<boolean> {
    const ask = async () => {
      const client = await this.waitUntilReady();
      await client.info();
    };
    return withRedisTimeout(ask(), timeoutMs).then(
      () => true,
      () => false,
    );
  }
}
