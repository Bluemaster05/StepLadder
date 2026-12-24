import {
  APPROVED_GRADER_IMAGES,
  DEFAULT_GRADER_IMAGE,
} from '../grader-configs/graderConfigDefaults';
import type {
  GraderSettings,
  GraderSettingsLimits,
} from '../grader-configs/graderConfigValues';
import { graderDockerEnabled } from '../grader-configs/graderDocker';

/**
 * Grader settings changed to what this server allows, with a warning for each change. An
 * import shouldn't fail over a limit only a platform admin can raise.
 */
export function fitToServer(
  settings: GraderSettings,
  limits: GraderSettingsLimits,
  /** What the settings belong to, for the warnings. */
  label: string,
): { settings: GraderSettings; warnings: string[] } {
  const fitted = { ...settings };
  const warnings: string[] = [];
  if (settings.timeoutSeconds > limits.maxGraderTimeoutSeconds) {
    fitted.timeoutSeconds = limits.maxGraderTimeoutSeconds;
    warnings.push(
      `${label}: its time limit was lowered from ${settings.timeoutSeconds} to ${fitted.timeoutSeconds} seconds, the most this server allows.`,
    );
  }
  if (settings.memoryMb > limits.maxGraderMemoryMb) {
    fitted.memoryMb = limits.maxGraderMemoryMb;
    warnings.push(
      `${label}: its memory limit was lowered from ${settings.memoryMb} to ${fitted.memoryMb} MB, the most this server allows.`,
    );
  }
  if (settings.allowDocker && !graderDockerEnabled()) {
    fitted.allowDocker = false;
    fitted.dockerImages = null;
    warnings.push(
      `${label}: "Allow Docker" was turned off because this server doesn't support it. A grader that uses Docker will fail here.`,
    );
  }
  if (!APPROVED_GRADER_IMAGES.some((image) => image === settings.image)) {
    fitted.image = DEFAULT_GRADER_IMAGE;
    warnings.push(
      `${label}: the image ${settings.image} isn't available on this server, so it was changed to ${DEFAULT_GRADER_IMAGE}. Choose the right one before grading with it.`,
    );
  }
  return { settings: fitted, warnings };
}
