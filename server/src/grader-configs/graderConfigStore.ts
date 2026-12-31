import * as os from 'os';
// Core EntityManager: these only need find/create/flush, so both the API and tests can call them
import {
  EntityManager,
  UniqueConstraintViolationException,
} from '@mikro-orm/core';
import { GraderConfig } from './entities/grader-config.entity';
import {
  PLATFORM_SETTINGS_ID,
  PlatformSettings,
} from './entities/platform-settings.entity';
import {
  BUILT_IN_GRADER_CONFIG,
  DEFAULT_ISOLATION_SETTINGS,
  DEFAULT_PLATFORM_LIMITS,
} from './graderConfigDefaults';
import { recommendCapacity } from './capacityRecommendation';
import { NetworkAccessEnum } from './enums/networkAccess.enum';
import type { StudentNetworkEnum } from './enums/studentNetwork.enum';
import { Step } from '../steps/entities/step.entity';
import type { GraderSettings } from './graderConfigValues';

/**
 * The config a run actually used, after caps were applied. Stored on every grading run,
 * so a run still shows its environment after the config is edited or deleted.
 */
export interface ResolvedGraderConfig {
  configId: number | null;
  name: string;
  isSystemDefault: boolean;
  image: string;
  networkAccess: NetworkAccessEnum;
  timeoutSeconds: number;
  memoryMb: number;
  // What the config asked for, when a platform cap lowered it
  requestedTimeoutSeconds: number;
  requestedMemoryMb: number;
  inputFilePath: string;
  outputFilePath: string;
  reportFilePath: string | null;
  studentDir: string;
  graderDir: string;
  textAnswerFileName: string;
  command: string;
  workingDir: string;
  unwrapSingleFolder: boolean;
  recordActivity: boolean;
  recordFileOpens: boolean;
  // Optional: snapshots saved before CPU caps existed don't have it
  cpuLimit?: number;
  // Optional: snapshots saved before setup images existed don't have them
  setupCommand?: string | null;
  // Optional: snapshots saved before Docker in runs existed don't have them
  allowDocker?: boolean;
  dockerImages?: string | null;
  // Largest image dockerImages may list, from the platform's image cap (Docker runs only)
  maxDockerImageMb?: number;
  // Optional: snapshots saved before isolated runs existed don't have them
  shareSubmission?: boolean;
  studentNetwork?: StudentNetworkEnum;
  studentMemoryMb?: number;
  // The step's build command (it lives on the step, not the config)
  buildCommand?: string | null;
}

/**
 * Saves a row there can only be one of. On a new server, requests that arrive together all
 * find it missing and add it; the ones that lose use the winner's. Saved on its own, so
 * losing doesn't break a transaction the caller is in.
 */
async function insertOnce(
  em: EntityManager,
  create: (own: EntityManager) => object,
): Promise<void> {
  const own = em.fork();
  try {
    await own.persist(create(own)).flush();
  } catch (err) {
    if (!(err instanceof UniqueConstraintViolationException)) throw err;
  }
}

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

  await insertOnce(em, (own) =>
    own.create(GraderConfig, {
      ...BUILT_IN_GRADER_CONFIG,
      isSystemDefault: true,
      owner: null,
    }),
  );
  return em.findOneOrFail(GraderConfig, { isSystemDefault: true });
}

/**
 * What "Apply recommended" on the Platform limits page would set for this server. Only a new
 * install starts with these; after that, admins decide.
 */
export function limitsForThisServer() {
  const { summary: _summary, ...limits } = recommendCapacity(
    os.cpus().length,
    os.totalmem() / (1024 * 1024),
  );
  return limits;
}

/** Platform-wide caps, created to fit this server if missing. */
export async function getPlatformSettings(
  em: EntityManager,
): Promise<PlatformSettings> {
  const existing = await em.findOne(PlatformSettings, {
    id: PLATFORM_SETTINGS_ID,
  });
  if (existing) return existing;

  await insertOnce(em, (own) =>
    own.create(PlatformSettings, {
      id: PLATFORM_SETTINGS_ID,
      ...DEFAULT_PLATFORM_LIMITS,
      ...limitsForThisServer(),
    }),
  );
  return em.findOneOrFail(PlatformSettings, { id: PLATFORM_SETTINGS_ID });
}

/** A saved config, or a playground lab's settings with its name. */
export interface ResolvableGraderConfig extends GraderSettings {
  id: number | null;
  name: string;
  isSystemDefault: boolean;
}

export function resolveGraderConfig(
  config: ResolvableGraderConfig,
  limits: PlatformSettings,
): ResolvedGraderConfig {
  return {
    configId: config.id,
    name: config.name,
    isSystemDefault: config.isSystemDefault,
    image: config.image,
    networkAccess: config.networkAccess,
    timeoutSeconds: Math.min(
      config.timeoutSeconds,
      limits.maxGraderTimeoutSeconds,
    ),
    memoryMb: Math.min(config.memoryMb, limits.maxGraderMemoryMb),
    cpuLimit: limits.graderCpuLimit ?? DEFAULT_PLATFORM_LIMITS.graderCpuLimit,
    requestedTimeoutSeconds: config.timeoutSeconds,
    requestedMemoryMb: config.memoryMb,
    inputFilePath: config.inputFilePath,
    outputFilePath: config.outputFilePath,
    reportFilePath: config.reportFilePath ?? null,
    studentDir: config.studentDir,
    graderDir: config.graderDir,
    textAnswerFileName: config.textAnswerFileName,
    command: config.command,
    workingDir: config.workingDir,
    unwrapSingleFolder: config.unwrapSingleFolder,
    recordActivity: config.recordActivity ?? false,
    recordFileOpens:
      (config.recordActivity ?? false) && (config.recordFileOpens ?? false),
    setupCommand: config.setupCommand ?? null,
    allowDocker: config.allowDocker ?? false,
    dockerImages: config.dockerImages ?? null,
    ...(config.allowDocker && { maxDockerImageMb: limits.maxImageMb }),
    shareSubmission:
      config.shareSubmission ?? DEFAULT_ISOLATION_SETTINGS.shareSubmission,
    studentNetwork:
      config.studentNetwork ?? DEFAULT_ISOLATION_SETTINGS.studentNetwork,
    studentMemoryMb: Math.min(
      config.studentMemoryMb ?? DEFAULT_ISOLATION_SETTINGS.studentMemoryMb,
      limits.maxGraderMemoryMb,
    ),
    buildCommand: null,
  };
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

// ---------------- Validation ----------------

const SAFE_PATH = /^[A-Za-z0-9._\-/]+$/;
const MAX_PATH_LENGTH = 200;

export interface GraderConfigPaths {
  inputFilePath: string;
  outputFilePath: string;
  reportFilePath?: string | null;
  studentDir: string;
  graderDir: string;
  textAnswerFileName: string;
  workingDir: string;
}

/** Normalize a workspace-relative path: no leading "./", no trailing or doubled slashes. */
export function normalizeWorkspacePath(value: string): string {
  const parts = value
    .trim()
    .split('/')
    .filter((part) => part !== '' && part !== '.');
  return parts.length === 0 ? '.' : parts.join('/');
}

function isInside(child: string, parent: string): boolean {
  return child === parent || child.startsWith(`${parent}/`);
}

function checkPath(
  label: string,
  raw: string,
  errors: string[],
  { allowRoot }: { allowRoot: boolean },
): string {
  const value = raw.trim();
  if (value === '') {
    errors.push(`${label} is required`);
    return value;
  }
  if (value.length > MAX_PATH_LENGTH) {
    errors.push(`${label} must be at most ${MAX_PATH_LENGTH} characters`);
  }
  if (value.startsWith('/') || value.includes('\\')) {
    errors.push(
      `${label} must be a relative path inside the workspace (use forward slashes, no leading /)`,
    );
  }
  if (!SAFE_PATH.test(value)) {
    errors.push(
      `${label} may only contain letters, numbers, ".", "_", "-" and "/"`,
    );
  }
  const normalized = normalizeWorkspacePath(value);
  if (normalized.split('/').includes('..')) {
    errors.push(`${label} can't use ".." to leave the workspace`);
  }
  if (!allowRoot && normalized === '.') {
    errors.push(`${label} can't be the workspace root`);
  }
  return normalized;
}

/**
 * Checks a config's paths. The files the app and grader use to talk must stay out of the
 * student's folder: otherwise a student could ship their own results file in their zip.
 */
export function validateGraderConfigPaths(paths: GraderConfigPaths): string[] {
  const errors: string[] = [];
  const studentDir = checkPath('Student folder', paths.studentDir, errors, {
    allowRoot: false,
  });
  const graderDir = checkPath('Grader folder', paths.graderDir, errors, {
    allowRoot: false,
  });
  const input = checkPath('Input file', paths.inputFilePath, errors, {
    allowRoot: false,
  });
  const output = checkPath('Output file', paths.outputFilePath, errors, {
    allowRoot: false,
  });
  checkPath('Working directory', paths.workingDir, errors, { allowRoot: true });
  const report = paths.reportFilePath?.trim()
    ? checkPath('Report file', paths.reportFilePath, errors, {
        allowRoot: false,
      })
    : null;

  if (!/^[A-Za-z0-9._-]+$/.test(paths.textAnswerFileName.trim())) {
    errors.push(
      'Text answer file name must be a plain file name (letters, numbers, ".", "_", "-")',
    );
  }

  if (isInside(studentDir, graderDir) || isInside(graderDir, studentDir)) {
    errors.push(
      "The student folder and grader folder can't be the same or inside each other",
    );
  }
  for (const [label, file] of [
    ['Input file', input],
    ['Output file', output],
    ['Report file', report],
  ] as const) {
    if (file && isInside(file, studentDir)) {
      errors.push(
        `${label} can't be inside the student folder, or a student could supply it in their submission`,
      );
    }
  }
  if (output === input) {
    errors.push("The input and output files can't be the same file");
  }
  if (report && (report === input || report === output)) {
    errors.push("The report file can't be the input or output file");
  }
  return errors;
}
