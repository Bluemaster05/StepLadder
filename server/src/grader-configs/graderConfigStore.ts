// Core EntityManager: these only need find/create/flush, so both the API and tests can call them
import { EntityManager } from '@mikro-orm/core';
import { GraderConfig } from './entities/grader-config.entity';
import {
  PLATFORM_SETTINGS_ID,
  PlatformSettings,
} from './entities/platform-settings.entity';
import {
  BUILT_IN_GRADER_CONFIG,
  DEFAULT_PLATFORM_LIMITS,
  resolveGraderConfig,
  type ResolvedGraderConfig,
} from '@stepladder/grading-core';
import { Step } from '../steps/entities/step.entity';

// A config's rules live in the grading core, which the desktop grader app shares
export {
  type GraderConfigPaths,
  normalizeWorkspacePath,
  resolveGraderConfig,
  type ResolvedGraderConfig,
  validateGraderConfigPaths,
} from '@stepladder/grading-core';

/** The app-wide default config, created with the built-in values if it doesn't exist yet. */
export async function getSystemDefaultConfig(
  em: EntityManager,
): Promise<GraderConfig> {
  const existing = await em.findOne(
    GraderConfig,
    { isSystemDefault: true },
    { orderBy: { id: 'asc' } },
  );
  if (existing) return existing;

  const created = em.create(GraderConfig, {
    ...BUILT_IN_GRADER_CONFIG,
    isSystemDefault: true,
    owner: null,
  });
  await em.persist(created).flush();
  return created;
}

/** Platform-wide caps, created with the built-in values if missing. */
export async function getPlatformSettings(
  em: EntityManager,
): Promise<PlatformSettings> {
  const existing = await em.findOne(PlatformSettings, {
    id: PLATFORM_SETTINGS_ID,
  });
  if (existing) return existing;

  const created = em.create(PlatformSettings, {
    id: PLATFORM_SETTINGS_ID,
    ...DEFAULT_PLATFORM_LIMITS,
  });
  await em.persist(created).flush();
  return created;
}

/** The config a step grades with right now: its own, or the app default. */
export async function resolveConfigForStep(
  em: EntityManager,
  stepId: number,
): Promise<ResolvedGraderConfig> {
  const step = await em.findOneOrFail(
    Step,
    { id: stepId },
    { populate: ['graderConfig'] },
  );
  const config = step.graderConfig ?? (await getSystemDefaultConfig(em));
  return {
    ...resolveGraderConfig(config, await getPlatformSettings(em)),
    buildCommand: step.buildCommand?.trim() || null,
  };
}
