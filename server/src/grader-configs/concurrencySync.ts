import { Logger } from '@nestjs/common';
import { once } from 'events';
import Redis from 'ioredis';
import {
  getQueuePrefix,
  getRedisConnection,
  REDIS_TIMEOUT_MS,
} from '../submissions/redisConnection';
import { stackOf } from '../logging/stackOf';

const logger = new Logger('ConcurrencySync');

export interface ConcurrencyUpdate {
  gradingConcurrency: number;
  sandboxConcurrency: number;
}

export interface ConcurrencySubscription {
  close(): Promise<void>;
}

export function concurrencyChannel(): string {
  return `${getQueuePrefix()}:runner-concurrency`;
}

export function clampConcurrency(value: unknown, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 1) return fallback;
  return Math.max(1, Math.floor(num));
}

export function parseConcurrencyUpdate(raw: string): ConcurrencyUpdate | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const record = parsed as Record<string, unknown>;
    const grading = Number(record.gradingConcurrency);
    const sandbox = Number(record.sandboxConcurrency);
    if (
      !Number.isInteger(grading) ||
      grading < 1 ||
      !Number.isInteger(sandbox) ||
      sandbox < 1
    ) {
      return null;
    }
    return { gradingConcurrency: grading, sandboxConcurrency: sandbox };
  } catch {
    return null;
  }
}

let publisher: Redis | null = null;

function getPublisher(): Redis {
  if (!publisher) {
    publisher = new Redis({
      ...getRedisConnection(),
      enableOfflineQueue: false,
    });
    publisher.on('error', (err) =>
      logger.warn(`Concurrency publisher Redis error: ${err.message}`),
    );
  }
  return publisher;
}

/** Close the shared Redis publisher (process shutdown, tests). */
export async function closeConcurrencyPublisher(): Promise<void> {
  const current = publisher;
  publisher = null;
  await current?.quit().catch(() => undefined);
}

/**
 * Notify running worker and sandbox processes that runner concurrency changed.
 * Best-effort: workers also re-read PlatformSettings periodically, so a transient Redis
 * error never fails the admin's save.
 */
export async function publishConcurrencyUpdate(
  update: ConcurrencyUpdate,
): Promise<void> {
  try {
    const redis = getPublisher();
    // The first change after a start opens the connection, which takes a moment
    if (redis.status !== 'ready') {
      await once(redis, 'ready', {
        signal: AbortSignal.timeout(REDIS_TIMEOUT_MS),
      });
    }
    await redis.publish(concurrencyChannel(), JSON.stringify(update));
  } catch (err) {
    logger.warn(
      `Could not publish runner concurrency update: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

/**
 * Subscribe to live concurrency updates from the API. Errors are logged and never thrown
 * so a Redis hiccup never brings down the worker or sandbox process.
 */
export function subscribeConcurrencyUpdates(
  onUpdate: (update: ConcurrencyUpdate) => void,
): ConcurrencySubscription {
  const channel = concurrencyChannel();
  const sub = new Redis(getRedisConnection());
  sub.on('error', (err) =>
    logger.warn(`Concurrency subscriber Redis error: ${err.message}`),
  );
  sub.on('message', (msgChannel, message) => {
    if (msgChannel !== channel) return;
    const update = parseConcurrencyUpdate(message);
    if (update) onUpdate(update);
  });
  void sub.subscribe(channel).catch((err: unknown) => {
    logger.warn('Failed to subscribe to concurrency updates', stackOf(err));
  });
  return {
    close: async () => {
      await sub.quit().catch(() => undefined);
    },
  };
}
