import type { NetworkAccessEnum } from './enums/networkAccess.enum';
import { checkDockerSettings, normalizeDockerImages } from './graderDocker';
import {
  normalizeWorkspacePath,
  validateGraderConfigPaths,
} from './graderConfigStore';

/**
 * A config's grading settings: everything but its name, description and notes. Saved
 * configs and playground labs both hold these, and both check them the same way.
 */
export interface GraderSettings {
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
  recordActivity?: boolean;
  recordFileOpens?: boolean;
  /** Run a Docker daemon in each run's container (needs Sysbox on the grading host). */
  allowDocker?: boolean;
  /** Images loaded into that daemon before the grader starts, one per line. */
  dockerImages?: string | null;
}

/** Settings after normalizeGraderSettings: optional values filled in. */
export interface NormalizedGraderSettings extends GraderSettings {
  reportFilePath: string | null;
  setupCommand: string | null;
  recordActivity: boolean;
  recordFileOpens: boolean;
  allowDocker: boolean;
  dockerImages: string | null;
}

export interface GraderSettingsLimits {
  maxGraderTimeoutSeconds: number;
  maxGraderMemoryMb: number;
}

/** Every problem with a config's settings, in words a teacher can act on. */
export function checkGraderSettings(
  values: GraderSettings,
  limits: GraderSettingsLimits,
): string[] {
  const errors = validateGraderConfigPaths(values);
  errors.push(...checkDockerSettings(values));
  if (!values.command.trim()) {
    errors.push('Command is required');
  }
  if (values.timeoutSeconds > limits.maxGraderTimeoutSeconds) {
    errors.push(
      `Time limit can be at most ${limits.maxGraderTimeoutSeconds} seconds (the platform maximum)`,
    );
  }
  if (values.memoryMb > limits.maxGraderMemoryMb) {
    errors.push(
      `Memory limit can be at most ${limits.maxGraderMemoryMb} MB (the platform maximum)`,
    );
  }
  return errors;
}

/** Trims values and tidies paths; call after checkGraderSettings found no problems. */
export function normalizeGraderSettings(
  values: GraderSettings,
): NormalizedGraderSettings {
  const recordActivity = values.recordActivity ?? false;
  return {
    image: values.image,
    networkAccess: values.networkAccess,
    timeoutSeconds: values.timeoutSeconds,
    memoryMb: values.memoryMb,
    inputFilePath: normalizeWorkspacePath(values.inputFilePath),
    outputFilePath: normalizeWorkspacePath(values.outputFilePath),
    reportFilePath: values.reportFilePath?.trim()
      ? normalizeWorkspacePath(values.reportFilePath)
      : null,
    studentDir: normalizeWorkspacePath(values.studentDir),
    graderDir: normalizeWorkspacePath(values.graderDir),
    textAnswerFileName: values.textAnswerFileName.trim(),
    setupCommand: values.setupCommand?.trim() || null,
    command: values.command.trim(),
    workingDir: normalizeWorkspacePath(values.workingDir),
    unwrapSingleFolder: values.unwrapSingleFolder,
    recordActivity,
    // File opens are part of the activity log, so they need it on
    recordFileOpens: recordActivity && (values.recordFileOpens ?? false),
    allowDocker: values.allowDocker ?? false,
    dockerImages: normalizeDockerImages(
      values.dockerImages,
      values.allowDocker ?? false,
    ),
  };
}

/** Just the settings of a saved config or anything shaped like one. */
export function pickGraderSettings(
  config: GraderSettings,
): NormalizedGraderSettings {
  return {
    image: config.image,
    networkAccess: config.networkAccess,
    timeoutSeconds: config.timeoutSeconds,
    memoryMb: config.memoryMb,
    inputFilePath: config.inputFilePath,
    outputFilePath: config.outputFilePath,
    reportFilePath: config.reportFilePath ?? null,
    studentDir: config.studentDir,
    graderDir: config.graderDir,
    textAnswerFileName: config.textAnswerFileName,
    setupCommand: config.setupCommand ?? null,
    command: config.command,
    workingDir: config.workingDir,
    unwrapSingleFolder: config.unwrapSingleFolder,
    recordActivity: config.recordActivity ?? false,
    recordFileOpens: config.recordFileOpens ?? false,
    allowDocker: config.allowDocker ?? false,
    dockerImages: config.dockerImages ?? null,
  };
}
