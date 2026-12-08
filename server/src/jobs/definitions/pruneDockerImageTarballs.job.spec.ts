import type { EntityManager } from '@mikro-orm/core';
import { describe, expect, it, vi } from 'vitest';
import { GraderConfig } from '../../grader-configs/entities/grader-config.entity';
import { Lab } from '../../labs/entities/lab.entity';

const pruneDockerImageTarballs = vi.hoisted(() =>
  vi.fn(() =>
    Promise.resolve({ removed: 2, removedBytes: 3 * 1024 * 1024, kept: 1 }),
  ),
);
vi.mock('../../submissions/dockerImageCache', () => ({
  pruneDockerImageTarballs,
}));

import {
  PruneDockerImageTarballsJob,
  UNUSED_TARBALL_HOURS,
} from './pruneDockerImageTarballs.job';

describe('PruneDockerImageTarballsJob', () => {
  it('keeps every image a Docker config or lab lists, and prunes the rest', async () => {
    const find = vi.fn((entity: unknown) => {
      if (entity === GraderConfig) {
        return Promise.resolve([
          { dockerImages: 'postgres:17\nredis:7' },
          { dockerImages: null },
        ]);
      }
      if (entity === Lab) {
        return Promise.resolve([
          { settings: { allowDocker: true, dockerImages: 'mongo:8' } },
          // Images left on a lab with Docker off don't count
          { settings: { allowDocker: false, dockerImages: 'mysql:9' } },
        ]);
      }
      return Promise.resolve([]);
    });
    const em = { find } as Pick<EntityManager, 'find'>;
    const now = new Date('2026-12-08T12:00:00Z');

    const result = await new PruneDockerImageTarballsJob().run(
      em as EntityManager,
      now,
    );

    expect(find).toHaveBeenCalledWith(
      GraderConfig,
      { allowDocker: true },
      { fields: ['dockerImages'] },
    );
    expect(pruneDockerImageTarballs).toHaveBeenCalledWith(
      new Set(['postgres:17', 'redis:7', 'mongo:8']),
      UNUSED_TARBALL_HOURS * 60 * 60 * 1000,
      now.getTime(),
    );
    expect(result).toEqual({ removed: 2, removedMb: 3, kept: 1 });
  });
});
