import { NetworkAccessEnum } from './networkAccess';

/** A grader config's own settings, as a teacher saves them. */
export interface GraderConfigValues {
  name: string;
  image: string;
  networkAccess: NetworkAccessEnum;
  timeoutSeconds: number;
  memoryMb: number;
  inputFilePath: string;
  outputFilePath: string;
  reportFilePath?: string | null;
  studentDir: string;
  graderDir: string;
  textAnswerFileName: string;
  setupCommand?: string | null;
  command: string;
  workingDir: string;
  unwrapSingleFolder: boolean;
  recordActivity: boolean;
  recordFileOpens: boolean;
}

/** The platform caps a config is held to. Platform admins can change them. */
export interface GraderLimits {
  maxGraderTimeoutSeconds: number;
  maxGraderMemoryMb: number;
}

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
  // Optional: snapshots saved before setup images existed don't have them
  setupCommand?: string | null;
  // The step's build command (it lives on the step, not the config)
  buildCommand?: string | null;
}

/** A saved config, or one loaded from a file (which has no id yet). */
export interface StoredGraderConfig extends GraderConfigValues {
  id?: number | null;
  isSystemDefault?: boolean;
}

/** The config a run uses: the saved values, held to the platform caps. */
export function resolveGraderConfig(
  config: StoredGraderConfig,
  limits: GraderLimits,
): ResolvedGraderConfig {
  return {
    configId: config.id ?? null,
    name: config.name,
    isSystemDefault: config.isSystemDefault ?? false,
    image: config.image,
    networkAccess: config.networkAccess,
    timeoutSeconds: Math.min(
      config.timeoutSeconds,
      limits.maxGraderTimeoutSeconds,
    ),
    memoryMb: Math.min(config.memoryMb, limits.maxGraderMemoryMb),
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
    recordActivity: config.recordActivity,
    recordFileOpens: config.recordActivity && config.recordFileOpens,
    setupCommand: config.setupCommand ?? null,
    buildCommand: null,
  };
}
