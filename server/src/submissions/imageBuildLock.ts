import { Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import Redis from 'ioredis';
import { setTimeout as sleep } from 'timers/promises';
import { stackOf } from '../logging/stackOf';
import { getQueuePrefix, getRedisConnection } from './redisConnection';

/**
 * Makes sure one image tag is built by one process at a time. The API, Sandbox and Grading
 * worker processes all build images, so a guard kept in memory isn't enough: each would
 * start its own `docker build -t <same tag>`, and the two builds would race on the tag.
 *
 * Each process still shares a build of a tag between its own callers in memory. Before
 * building, it takes a lock on the tag in Redis; a process that finds the lock taken waits
 * for it, then checks whether the image now exists before building it itself.
 */

const logger = new Logger('ImageBuildLock');

/** The lock commands a build needs: Redis on the server, a Map in tests. */
export interface BuildLockStore {
  /** Take the lock for ttlMs if nobody holds it; true when taken. */
  acquire(key: string, owner: string, ttlMs: number): Promise<boolean>;
  /** Extend the lock if this owner still holds it; false when it was lost. */
  renew(key: string, owner: string, ttlMs: number): Promise<boolean>;
  /** Drop the lock if this owner still holds it. */
  release(key: string, owner: string): Promise<void>;
}

export interface BuildLockTiming {
  /** How long a lock lasts without renewal, so a process that dies frees it. */
  ttlMs: number;
  /** How often the holder renews it. */
  renewMs: number;
  /** How often a waiting process tries again. */
  pollMs: number;
  /** How long a lock command may take before the build goes on without the lock. */
  commandTimeoutMs: number;
}

export const DEFAULT_BUILD_LOCK_TIMING: BuildLockTiming = {
  ttlMs: 30_000,
  renewMs: 10_000,
  pollMs: 2_000,
  commandTimeoutMs: 5_000,
};

export interface BuildOnceOptions {
  /**
   * The tag to lock across processes, when the in-process key differs from it (a rebuild
   * from scratch is keyed `<tag>#nocache` but must not run alongside a build of <tag>).
   */
  lockTag?: string;
  /**
   * Checked once the lock is held: true when another process built the image while this
   * one waited, so it needn't be built again.
   */
  isBuilt?: () => Promise<boolean>;
}

/** The Redis commands the lock uses. */
export interface BuildLockRedis {
  set(
    key: string,
    value: string,
    px: 'PX',
    ttlMs: number,
    nx: 'NX',
  ): Promise<string | null>;
  eval(
    script: string,
    numKeys: number,
    ...args: (string | number)[]
  ): Promise<unknown>;
}

// Only the owner may extend or drop its lock, so a holder whose lock expired can't remove
// the next holder's
const RENEW_SCRIPT = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('pexpire', KEYS[1], ARGV[2]) else return 0 end`;
const RELEASE_SCRIPT = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end`;

export function redisBuildLockStore(redis: BuildLockRedis): BuildLockStore {
  return {
    async acquire(key, owner, ttlMs) {
      return (await redis.set(key, owner, 'PX', ttlMs, 'NX')) === 'OK';
    },
    async renew(key, owner, ttlMs) {
      return (await redis.eval(RENEW_SCRIPT, 1, key, owner, ttlMs)) === 1;
    },
    async release(key, owner) {
      await redis.eval(RELEASE_SCRIPT, 1, key, owner);
    },
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error(`No answer from Redis within ${ms} ms`)),
      ms,
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** The Redis key locking a tag. */
export function buildLockKey(tag: string): string {
  return `${getQueuePrefix()}:image-build:${tag}`;
}

/** Shares builds of a tag within this process and locks the tag across processes. */
export class ImageBuildCoordinator {
  private readonly builds = new Map<string, Promise<void>>();

  constructor(
    private readonly store: () => BuildLockStore,
    private readonly timing: BuildLockTiming = DEFAULT_BUILD_LOCK_TIMING,
  ) {}

  /**
   * Run `build` for this key unless this process is already building it, in which case
   * wait for that build.
   */
  buildOnce(
    key: string,
    build: () => Promise<void>,
    options: BuildOnceOptions = {},
  ): Promise<void> {
    let running = this.builds.get(key);
    if (!running) {
      running = this.buildLocked(
        options.lockTag ?? key,
        build,
        options.isBuilt,
      ).finally(() => this.builds.delete(key));
      this.builds.set(key, running);
    }
    return running;
  }

  /** The build of this key running in this process, if any. */
  inFlight(key: string): Promise<void> | undefined {
    return this.builds.get(key);
  }

  private async buildLocked(
    tag: string,
    build: () => Promise<void>,
    isBuilt: (() => Promise<boolean>) | undefined,
  ): Promise<void> {
    const key = buildLockKey(tag);
    const owner = randomUUID();
    const held = await this.acquire(key, owner);
    const renewal = held ? this.keepRenewing(key, owner) : undefined;
    try {
      if (isBuilt && (await isBuilt())) return;
      await build();
    } finally {
      clearInterval(renewal);
      if (held) {
        await this.command(this.store().release(key, owner)).catch(
          (err: unknown) =>
            // It expires on its own soon after
            logger.warn(`Could not release ${key}`, stackOf(err)),
        );
      }
    }
  }

  /**
   * Wait until this process holds the lock. False when Redis can't be reached: the build
   * then goes ahead unlocked, as it would have before the lock existed, rather than fail.
   * A holder that dies stops renewing, so its lock expires and the wait ends.
   */
  private async acquire(key: string, owner: string): Promise<boolean> {
    for (;;) {
      let taken: boolean;
      try {
        taken = await this.command(
          this.store().acquire(key, owner, this.timing.ttlMs),
        );
      } catch (err) {
        logger.warn(
          `Could not take ${key}; building without the lock`,
          stackOf(err),
        );
        return false;
      }
      if (taken) return true;
      await sleep(this.timing.pollMs);
    }
  }

  private keepRenewing(key: string, owner: string): NodeJS.Timeout {
    return setInterval(() => {
      this.command(this.store().renew(key, owner, this.timing.ttlMs))
        .then((renewed) => {
          if (!renewed) {
            logger.warn(
              `Lost ${key} while building; another process may build it too`,
            );
          }
        })
        .catch((err: unknown) =>
          logger.warn(`Could not renew ${key}`, stackOf(err)),
        );
    }, this.timing.renewMs);
  }

  private command<T>(promise: Promise<T>): Promise<T> {
    return withTimeout(promise, this.timing.commandTimeoutMs);
  }
}

let store: BuildLockStore | null = null;
let connection: Redis | null = null;

/** The lock store builds use: Redis, connected on first use. */
export function buildLockStore(): BuildLockStore {
  if (!store) {
    connection = new Redis(getRedisConnection());
    connection.on('error', (err) =>
      logger.warn('Build lock connection error', stackOf(err)),
    );
    store = redisBuildLockStore(connection);
  }
  return store;
}

/** Use another store (tests), or null to go back to Redis on next use. */
export function setBuildLockStore(next: BuildLockStore | null): void {
  store = next;
}

/** Close the shared lock connection (process shutdown, tests). */
export async function closeBuildLock(): Promise<void> {
  const open = connection;
  connection = null;
  store = null;
  await open?.quit().catch(() => undefined);
}
