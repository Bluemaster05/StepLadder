import type { RedisOptions } from 'bullmq';

export function getRedisConnection(): RedisOptions {
  return {
    host: process.env.REDIS_HOST ?? '127.0.0.1',
    port: process.env.REDIS_PORT ? parseInt(process.env.REDIS_PORT) : 6379,
    // Unset in development, where Redis has no password
    password: process.env.REDIS_PASSWORD || undefined,
    maxRetriesPerRequest: null,
    retryStrategy: (times: number) => Math.min(times * 50, 2000),
  };
}

// How long a request waits for Redis before giving up on it
export const REDIS_TIMEOUT_MS = 2000;

/** The promise's result, or an error if Redis takes too long to answer. */
export function withRedisTimeout<T>(
  promise: Promise<T>,
  ms = REDIS_TIMEOUT_MS,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error(`No answer from Redis within ${ms} ms`)),
      ms,
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Redis key prefix for the grading queue. Each environment gets its own, so e2e tests
 * (NODE_ENV=test) never enqueue jobs that a dev server's worker on the same Redis would
 * pick up and run against the dev database. QUEUE_PREFIX overrides it.
 */
export function getQueuePrefix(): string {
  if (process.env.QUEUE_PREFIX) {
    return process.env.QUEUE_PREFIX;
  }
  return process.env.NODE_ENV === 'test' ? 'bull-test' : 'bull';
}
