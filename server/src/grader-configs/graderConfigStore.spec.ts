import type { EntityManager } from '@mikro-orm/core';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  getPlatformSettings,
  getSystemDefaultConfig,
  resolveConfigForStep,
} from './graderConfigStore';
import { GraderConfig } from './entities/grader-config.entity';
import {
  PLATFORM_SETTINGS_ID,
  PlatformSettings,
} from './entities/platform-settings.entity';
import {
  BUILT_IN_GRADER_CONFIG,
  DEFAULT_PLATFORM_LIMITS,
} from './graderConfigDefaults';
import { NetworkAccessEnum } from './enums/networkAccess.enum';
import { Step } from '../steps/entities/step.entity';
import {
  asEntityManager,
  createMockEntityManager,
  type MockEntityManager,
} from '../test-utils/mock-entity-manager';

const makeConfig = (overrides: Partial<GraderConfig> = {}): GraderConfig =>
  Object.assign(new GraderConfig(), {
    ...BUILT_IN_GRADER_CONFIG,
    id: 10,
    name: 'Custom',
    isSystemDefault: false,
    ...overrides,
  });

const makeLimits = (
  overrides: Partial<PlatformSettings> = {},
): PlatformSettings =>
  Object.assign(new PlatformSettings(), {
    id: PLATFORM_SETTINGS_ID,
    ...DEFAULT_PLATFORM_LIMITS,
    ...overrides,
  });

describe('graderConfigStore', () => {
  let em: MockEntityManager;
  let coreEm: EntityManager;

  beforeEach(() => {
    em = createMockEntityManager();
    coreEm = asEntityManager(em);
  });

  describe('getSystemDefaultConfig', () => {
    it('returns the existing default without creating one', async () => {
      const existing = makeConfig({ id: 1, isSystemDefault: true });
      em.findOne.mockResolvedValue(existing);

      await expect(getSystemDefaultConfig(coreEm)).resolves.toBe(existing);
      expect(em.findOne).toHaveBeenCalledWith(
        GraderConfig,
        { isSystemDefault: true },
        { orderBy: { id: 'asc' } },
      );
      expect(em.create).not.toHaveBeenCalled();
      expect(em.flush).not.toHaveBeenCalled();
    });

    it('creates the default from built-in values when missing', async () => {
      em.findOne.mockResolvedValue(null);

      const created = await getSystemDefaultConfig(coreEm);

      expect(em.create).toHaveBeenCalledWith(GraderConfig, {
        ...BUILT_IN_GRADER_CONFIG,
        isSystemDefault: true,
        owner: null,
      });
      expect(em.persist).toHaveBeenCalledWith(created);
      expect(em.flush).toHaveBeenCalledTimes(1);
      expect(created).toMatchObject({ isSystemDefault: true, owner: null });
    });
  });

  describe('getPlatformSettings', () => {
    it('returns existing settings', async () => {
      const existing = makeLimits({ maxGraderMemoryMb: 4096 });
      em.findOne.mockResolvedValue(existing);

      await expect(getPlatformSettings(coreEm)).resolves.toBe(existing);
      expect(em.findOne).toHaveBeenCalledWith(PlatformSettings, {
        id: PLATFORM_SETTINGS_ID,
      });
      expect(em.create).not.toHaveBeenCalled();
    });

    it('creates the settings row with default caps when missing', async () => {
      em.findOne.mockResolvedValue(null);

      const created = await getPlatformSettings(coreEm);

      expect(em.create).toHaveBeenCalledWith(PlatformSettings, {
        id: PLATFORM_SETTINGS_ID,
        ...DEFAULT_PLATFORM_LIMITS,
      });
      expect(em.persist).toHaveBeenCalledWith(created);
      expect(em.flush).toHaveBeenCalledTimes(1);
    });
  });

  describe('resolveConfigForStep', () => {
    it("uses the step's own config", async () => {
      const config = makeConfig({ timeoutSeconds: 1000 });
      em.findOneOrFail.mockResolvedValue({ id: 3, graderConfig: config });
      em.findOne.mockResolvedValue(makeLimits());

      const resolved = await resolveConfigForStep(coreEm, 3);

      expect(em.findOneOrFail).toHaveBeenCalledWith(
        Step,
        { id: 3 },
        { populate: ['graderConfig'] },
      );
      expect(resolved.configId).toBe(10);
      expect(resolved.timeoutSeconds).toBe(600);
      expect(resolved.requestedTimeoutSeconds).toBe(1000);
      // only the platform settings lookup, no default-config lookup
      expect(em.findOne).toHaveBeenCalledTimes(1);
      expect(em.findOne).toHaveBeenCalledWith(PlatformSettings, {
        id: PLATFORM_SETTINGS_ID,
      });
    });

    it.each([null, undefined])(
      'falls back to the existing app default when the step config is %s',
      async (graderConfig) => {
        const defaultConfig = makeConfig({
          id: 1,
          name: 'App default',
          isSystemDefault: true,
        });
        em.findOneOrFail.mockResolvedValue({ id: 3, graderConfig });
        em.findOne.mockImplementation((entity: unknown) =>
          Promise.resolve(
            entity === GraderConfig ? defaultConfig : makeLimits(),
          ),
        );

        const resolved = await resolveConfigForStep(coreEm, 3);

        expect(resolved.configId).toBe(1);
        expect(resolved.isSystemDefault).toBe(true);
        expect(em.create).not.toHaveBeenCalled();
      },
    );

    it('creates both the app default and platform settings when neither exists', async () => {
      em.findOneOrFail.mockResolvedValue({ id: 3, graderConfig: null });
      em.findOne.mockResolvedValue(null);

      const resolved = await resolveConfigForStep(coreEm, 3);

      expect(em.create).toHaveBeenCalledWith(
        GraderConfig,
        expect.objectContaining({ isSystemDefault: true, owner: null }),
      );
      expect(em.create).toHaveBeenCalledWith(
        PlatformSettings,
        expect.objectContaining({ id: PLATFORM_SETTINGS_ID }),
      );
      expect(em.flush).toHaveBeenCalledTimes(2);
      expect(resolved).toMatchObject({
        name: BUILT_IN_GRADER_CONFIG.name,
        isSystemDefault: true,
        timeoutSeconds: BUILT_IN_GRADER_CONFIG.timeoutSeconds,
        memoryMb: BUILT_IN_GRADER_CONFIG.memoryMb,
        reportFilePath: null,
      });
    });

    it('propagates a missing step', async () => {
      em.findOneOrFail.mockRejectedValue(new Error('Step not found'));
      await expect(resolveConfigForStep(coreEm, 404)).rejects.toThrow(
        'Step not found',
      );
      expect(em.findOne).not.toHaveBeenCalled();
    });
  });
});
