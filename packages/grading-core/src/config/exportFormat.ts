import type { GraderLimits } from './resolvedConfig';
import {
  type GraderConfigInput,
  validateGraderConfig,
} from './validateGraderConfig';

export const GRADER_CONFIG_EXPORT_FORMAT = 'stepladder-grader-config';
export const GRADER_CONFIG_EXPORT_VERSION = 1;

/**
 * A grader config as a JSON file, so a teacher can keep it with their grader's source and
 * load it again, on the website or in the desktop app.
 */
export interface GraderConfigExport<Config = GraderConfigInput> {
  format: typeof GRADER_CONFIG_EXPORT_FORMAT;
  version: number;
  exportedAt?: string;
  config: Config;
}

export type ParsedGraderConfigExport =
  { ok: true; file: GraderConfigExport } | { ok: false; errors: string[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Reads a config file (already parsed from JSON) and checks it exactly like saving a
 * config: the file's format and version first, then every config rule.
 */
export function parseGraderConfigExport(
  json: unknown,
  limits: GraderLimits,
): ParsedGraderConfigExport {
  if (!isRecord(json)) {
    return { ok: false, errors: ['The file must contain a JSON object'] };
  }
  const errors: string[] = [];
  if (json.format !== GRADER_CONFIG_EXPORT_FORMAT) {
    errors.push(`format must be "${GRADER_CONFIG_EXPORT_FORMAT}"`);
  }
  if (json.version !== GRADER_CONFIG_EXPORT_VERSION) {
    errors.push(`version must be ${GRADER_CONFIG_EXPORT_VERSION}`);
  }
  if (json.exportedAt !== undefined && typeof json.exportedAt !== 'string') {
    errors.push('exportedAt must be text');
  }
  if (!isRecord(json.config)) {
    errors.push('config must be an object');
    return { ok: false, errors };
  }
  if (errors.length > 0) return { ok: false, errors };

  const configErrors = validateGraderConfig(json.config, limits);
  if (configErrors.length > 0) return { ok: false, errors: configErrors };
  return {
    ok: true,
    file: {
      format: GRADER_CONFIG_EXPORT_FORMAT,
      version: GRADER_CONFIG_EXPORT_VERSION,
      exportedAt:
        typeof json.exportedAt === 'string' ? json.exportedAt : undefined,
      config: json.config,
    },
  };
}
