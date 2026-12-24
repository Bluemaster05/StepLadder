import { type EntityManager } from '@mikro-orm/postgresql';
import { type MockInstance } from 'vitest';
import { LoggingSettingsService } from './loggingSettings.service';
import { RequestLogModeEnum } from './enums/requestLogMode.enum';
import * as store from '../grader-configs/graderConfigStore';
import { type PlatformSettings } from '../grader-configs/entities/platform-settings.entity';

describe('LoggingSettingsService.cached', () => {
  const limit = {
    method: 'GET',
    route: '/api/steps/:id',
    slowRequestMs: 5000,
    flagOverMs: null,
  };
  const em = {
    fork: () => ({ find: () => Promise.resolve([limit]) }),
  } as unknown as EntityManager;
  const settings = {
    requestLogMode: RequestLogModeEnum.ALL,
    logRetentionDays: 30,
    slowRequestMs: 1000,
  } as PlatformSettings;
  const rules = {
    ...settings,
    endpointLimits: new Map([['GET /api/steps/:id', limit]]),
  };
  let getPlatformSettings: MockInstance<typeof store.getPlatformSettings>;

  beforeEach(() => {
    getPlatformSettings = vi
      .spyOn(store, 'getPlatformSettings')
      .mockResolvedValue(settings);
  });

  afterEach(() => {
    getPlatformSettings.mockRestore();
  });

  it('serves concurrent requests from one lookup', async () => {
    const service = new LoggingSettingsService(em);
    const results = await Promise.all([
      service.cached(),
      service.cached(),
      service.cached(),
    ]);
    expect(results).toEqual([rules, rules, rules]);
    expect(getPlatformSettings).toHaveBeenCalledTimes(1);
  });

  it('tries again after a failed lookup', async () => {
    getPlatformSettings.mockRejectedValueOnce(new Error('db down'));
    const service = new LoggingSettingsService(em);
    await expect(service.cached()).rejects.toThrow('db down');
    await expect(service.cached()).resolves.toEqual(rules);
    expect(getPlatformSettings).toHaveBeenCalledTimes(2);
  });
});
