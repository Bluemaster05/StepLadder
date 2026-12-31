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
      `${label}: Time limit lowered from ${settings.timeoutSeconds} to ${fitted.timeoutSeconds} seconds (server maximum).`,
    );
  }
  if (settings.memoryMb > limits.maxGraderMemoryMb) {
    fitted.memoryMb = limits.maxGraderMemoryMb;
    warnings.push(
      `${label}: Memory limit lowered from ${settings.memoryMb} to ${fitted.memoryMb} MB (server maximum).`,
    );
  }
  if ((settings.studentMemoryMb ?? 0) > limits.maxGraderMemoryMb) {
    fitted.studentMemoryMb = limits.maxGraderMemoryMb;
    // COPY-AUDIT: claude-opus
    warnings.push(
      `${label}: Student memory limit lowered from ${settings.studentMemoryMb} to ${fitted.studentMemoryMb} MB (server maximum).`,
    );
  }
  if (settings.allowDocker && !graderDockerEnabled()) {
    fitted.allowDocker = false;
    fitted.dockerImages = null;
    warnings.push(
      `${label}: "Allow Docker" was disabled because this server does not support it. Graders that require Docker will fail.`,
    );
  }
  if (!APPROVED_GRADER_IMAGES.some((image) => image === settings.image)) {
    fitted.image = DEFAULT_GRADER_IMAGE;
    warnings.push(
      `${label}: Image "${settings.image}" is not available on this server and was replaced with "${DEFAULT_GRADER_IMAGE}". Select a compatible image before grading.`,
    );
  }
  return { settings: fitted, warnings };
}
