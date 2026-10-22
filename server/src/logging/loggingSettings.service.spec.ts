import { type EntityManager } from '@mikro-orm/postgresql';
import { type MockInstance } from 'vitest';
import { LoggingSettingsService } from './loggingSettings.service';
import { RequestLogModeEnum } from './enums/requestLogMode.enum';
import * as store from '../grader-configs/graderConfigStore';
import { type PlatformSettings } from '../grader-configs/entities/platform-settings.entity';

describe('LoggingSettingsService.requestLogMode', () => {
  const em = { fork: () => ({}) } as unknown as EntityManager;
  const settings = {
    requestLogMode: RequestLogModeEnum.ALL,
  } as PlatformSettings;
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
    const modes = await Promise.all([
      service.requestLogMode(),
      service.requestLogMode(),
      service.requestLogMode(),
    ]);
    expect(modes).toEqual([
      RequestLogModeEnum.ALL,
      RequestLogModeEnum.ALL,
      RequestLogModeEnum.ALL,
    ]);
    expect(getPlatformSettings).toHaveBeenCalledTimes(1);
  });

  it('tries again after a failed lookup', async () => {
    getPlatformSettings.mockRejectedValueOnce(new Error('db down'));
    const service = new LoggingSettingsService(em);
    await expect(service.requestLogMode()).rejects.toThrow('db down');
    await expect(service.requestLogMode()).resolves.toBe(
      RequestLogModeEnum.ALL,
    );
    expect(getPlatformSettings).toHaveBeenCalledTimes(2);
  });
});
