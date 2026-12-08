import { ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { HealthController } from './health.controller';
import {
  asEntityManager,
  createMockEntityManager,
} from '../test-utils/mock-entity-manager';

function controllerWith(execute: () => Promise<unknown>): HealthController {
  const em = Object.assign(createMockEntityManager(), {
    getConnection: () => ({ execute }),
  });
  return new HealthController(asEntityManager(em));
}

describe('HealthController', () => {
  it('reports ok when the database answers', async () => {
    const execute = vi.fn().mockResolvedValue([{ '?column?': 1 }]);
    await expect(controllerWith(execute).check()).resolves.toEqual({
      status: 'ok',
    });
    expect(execute).toHaveBeenCalledWith('select 1');
  });

  it('answers 503 when the database is down', async () => {
    const execute = vi.fn().mockRejectedValue(new Error('connection refused'));
    await expect(controllerWith(execute).check()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
