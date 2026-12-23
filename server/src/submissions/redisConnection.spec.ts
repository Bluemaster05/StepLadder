import { describe, it, expect, afterEach, vi } from 'vitest';
import { getQueuePrefix, getRedisConnection } from './redisConnection';

describe('redisConnection', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe('getRedisConnection', () => {
    it('defaults to 127.0.0.1:6379', () => {
      vi.stubEnv('REDIS_HOST', undefined);
      vi.stubEnv('REDIS_PORT', undefined);
      const conn = getRedisConnection();
      expect(conn.host).toBe('127.0.0.1');
      expect(conn.port).toBe(6379);
      expect(conn.maxRetriesPerRequest).toBeNull();
    });

    it('reads host and port from the environment', () => {
      vi.stubEnv('REDIS_HOST', 'redis.internal');
      vi.stubEnv('REDIS_PORT', '6380');
      const conn = getRedisConnection();
      expect(conn.host).toBe('redis.internal');
      expect(conn.port).toBe(6380);
    });

    it('treats an empty REDIS_PORT as unset', () => {
      vi.stubEnv('REDIS_PORT', '');
      expect(getRedisConnection().port).toBe(6379);
    });

    it('sends a password only when one is set', () => {
      vi.stubEnv('REDIS_PASSWORD', '');
      expect(getRedisConnection().password).toBeUndefined();
      vi.stubEnv('REDIS_PASSWORD', 'secret');
      expect(getRedisConnection().password).toBe('secret');
    });

    it('backs off 50ms per retry, capped at 2s', () => {
      const { retryStrategy } = getRedisConnection();
      expect(retryStrategy).toBeTypeOf('function');
      expect(retryStrategy?.(1)).toBe(50);
      expect(retryStrategy?.(10)).toBe(500);
      expect(retryStrategy?.(40)).toBe(2000);
      expect(retryStrategy?.(1000)).toBe(2000);
    });
  });

  describe('getQueuePrefix', () => {
    it('uses QUEUE_PREFIX when set', () => {
      vi.stubEnv('QUEUE_PREFIX', 'custom');
      vi.stubEnv('NODE_ENV', 'test');
      expect(getQueuePrefix()).toBe('custom');
    });

    it('uses bull-test under NODE_ENV=test', () => {
      vi.stubEnv('QUEUE_PREFIX', '');
      vi.stubEnv('NODE_ENV', 'test');
      expect(getQueuePrefix()).toBe('bull-test');
    });

    it.each(['development', 'production'])(
      'uses bull under NODE_ENV=%s',
      (env) => {
        vi.stubEnv('QUEUE_PREFIX', undefined);
        vi.stubEnv('NODE_ENV', env);
        expect(getQueuePrefix()).toBe('bull');
      },
    );
  });
});
