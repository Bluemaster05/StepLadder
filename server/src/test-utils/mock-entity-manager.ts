import { vi, type Mock } from 'vitest';
import type { EntityManager } from '@mikro-orm/postgresql';

/** EntityManager methods the unit tests stub out. */
type MockedMethods =
  | 'findOne'
  | 'find'
  | 'findAll'
  | 'findOneOrFail'
  | 'create'
  | 'persist'
  | 'flush'
  | 'remove'
  | 'getReference'
  | 'count'
  | 'nativeUpdate'
  | 'nativeDelete'
  | 'populate'
  | 'refresh'
  | 'insert'
  | 'insertMany'
  | 'upsert'
  | 'upsertMany'
  | 'createQueryBuilder'
  | 'fork'
  | 'transactional';

/**
 * A vi.fn() for each mocked EntityManager method. The mocks are loosely typed on their
 * arguments (MikroORM's generic overloads can't be reproduced by vi.fn()), but the key set
 * is tied to the real EntityManager so a renamed method fails to compile.
 */
export type MockEntityManager = {
  [K in MockedMethods & keyof EntityManager]: Mock;
};

/**
 * Builds a fresh EntityManager mock. Defaults:
 * - persist / remove return the mock itself so `em.persist(x).flush()` chains work
 * - flush resolves to undefined
 * - create returns the data object it was given, and findOneOrFail the last one created of
 *   that entity
 * - fork returns the same mock
 * - nativeUpdate resolves to 1 (one row changed), nativeDelete to 0
 * - populate and refresh resolve to the entity it was given
 * - transactional runs the callback with the mock
 */
export function createMockEntityManager(): MockEntityManager {
  const em = {} as MockEntityManager;
  em.findOne = vi.fn().mockResolvedValue(null);
  em.find = vi.fn().mockResolvedValue([]);
  em.findAll = vi.fn().mockResolvedValue([]);
  const created = new Map<unknown, unknown>();
  em.findOneOrFail = vi.fn((entity: unknown) =>
    Promise.resolve(created.get(entity)),
  );
  em.create = vi.fn((entity: unknown, data: unknown) => {
    created.set(entity, data);
    return data;
  });
  em.persist = vi.fn(() => em);
  em.flush = vi.fn().mockResolvedValue(undefined);
  em.remove = vi.fn(() => em);
  em.getReference = vi.fn((_entity: unknown, id: unknown) => ({ id }));
  em.count = vi.fn().mockResolvedValue(0);
  em.nativeUpdate = vi.fn().mockResolvedValue(1);
  em.nativeDelete = vi.fn().mockResolvedValue(0);
  em.populate = vi.fn((entity: unknown) => Promise.resolve(entity));
  em.refresh = vi.fn((entity: unknown) => Promise.resolve(entity));
  em.insert = vi.fn().mockResolvedValue(1);
  em.insertMany = vi.fn().mockResolvedValue([]);
  em.upsert = vi.fn((_entity: unknown, data: unknown) => Promise.resolve(data));
  em.upsertMany = vi.fn().mockResolvedValue([]);
  em.createQueryBuilder = vi.fn();
  em.fork = vi.fn(() => em);
  em.transactional = vi.fn(
    async (cb: (em: MockEntityManager) => unknown) => await cb(em),
  );
  return em;
}

/** The single place a mock is cast to EntityManager for passing into code under test. */
export function asEntityManager(mock: MockEntityManager): EntityManager {
  return mock as unknown as EntityManager;
}
