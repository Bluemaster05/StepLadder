import { FailFastQueue } from './failFastQueue';
import { getRedisConnection, REDIS_TIMEOUT_MS } from './redisConnection';

describe('FailFastQueue', () => {
  it('fails instead of waiting when Redis was never up', async () => {
    const queue = new FailFastQueue<{ id: number }>('fail-fast-test', {
      // Nothing listens on port 1
      connection: {
        ...getRedisConnection(),
        host: '127.0.0.1',
        port: 1,
        enableOfflineQueue: false,
      },
    });
    queue.on('error', () => undefined);
    try {
      const startedAt = Date.now();
      const message = /No answer from Redis/;
      await Promise.all([
        expect(queue.add('job', { id: 1 })).rejects.toThrow(message),
        expect(
          queue.addBulk([{ name: 'job', data: { id: 1 } }]),
        ).rejects.toThrow(message),
        expect(queue.getWorkers()).rejects.toThrow(message),
        expect(queue.isReachable()).resolves.toBe(false),
      ]);
      expect(Date.now() - startedAt).toBeLessThan(REDIS_TIMEOUT_MS * 2);
    } finally {
      await queue.close();
    }
  });
});
