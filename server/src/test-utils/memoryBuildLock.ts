import type { BuildLockStore } from '../submissions/imageBuildLock';

/**
 * A build lock kept in a Map, standing in for Redis. Share one between several
 * ImageBuildCoordinators to act as several processes.
 */
export function memoryBuildLockStore(): BuildLockStore {
  const locks = new Map<string, { owner: string; expiresAt: number }>();
  const holder = (key: string) => {
    const lock = locks.get(key);
    if (lock && lock.expiresAt <= Date.now()) {
      locks.delete(key);
      return undefined;
    }
    return lock;
  };
  return {
    acquire(key, owner, ttlMs) {
      if (holder(key)) return Promise.resolve(false);
      locks.set(key, { owner, expiresAt: Date.now() + ttlMs });
      return Promise.resolve(true);
    },
    renew(key, owner, ttlMs) {
      const lock = holder(key);
      if (lock?.owner !== owner) return Promise.resolve(false);
      lock.expiresAt = Date.now() + ttlMs;
      return Promise.resolve(true);
    },
    release(key, owner) {
      if (holder(key)?.owner === owner) locks.delete(key);
      return Promise.resolve();
    },
  };
}
