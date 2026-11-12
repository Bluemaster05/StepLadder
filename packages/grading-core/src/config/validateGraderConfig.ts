import { APPROVED_GRADER_IMAGES } from './defaults';
import { NetworkAccessEnum } from './networkAccess';
import { MAX_PATH_LENGTH, validateGraderConfigPaths } from './paths';
import type { GraderLimits } from './resolvedConfig';

export const MAX_NAME_LENGTH = 80;
export const MAX_DESCRIPTION_LENGTH = 500;
export const MAX_NOTES_LENGTH = 10000;
export const MAX_SETUP_COMMAND_LENGTH = 4000;
export const MAX_COMMAND_LENGTH = 500;
export const MAX_TEXT_ANSWER_FILE_NAME_LENGTH = 100;
export const MIN_TIMEOUT_SECONDS = 1;
export const MIN_MEMORY_MB = 64;

/**
 * A config as it arrives from a form, an API call or a file. Field types aren't trusted
 * yet: each one is checked before it is used.
 */
export type GraderConfigInput = Record<string, unknown>;

const STRING_FIELDS: ReadonlyArray<{
  key: string;
  label: string;
  max: number;
  required: boolean;
}> = [
  { key: 'name', label: 'Name', max: MAX_NAME_LENGTH, required: true },
  {
    key: 'description',
    label: 'Description',
    max: MAX_DESCRIPTION_LENGTH,
    required: false,
  },
  { key: 'notes', label: 'Notes', max: MAX_NOTES_LENGTH, required: false },
  {
    key: 'inputFilePath',
    label: 'Input file',
    max: MAX_PATH_LENGTH,
    required: true,
  },
  {
    key: 'outputFilePath',
    label: 'Output file',
    max: MAX_PATH_LENGTH,
    required: true,
  },
  {
    key: 'reportFilePath',
    label: 'Report file',
    max: MAX_PATH_LENGTH,
    required: false,
  },
  {
    key: 'studentDir',
    label: 'Student folder',
    max: MAX_PATH_LENGTH,
    required: true,
  },
  {
    key: 'graderDir',
    label: 'Grader folder',
    max: MAX_PATH_LENGTH,
    required: true,
  },
  {
    key: 'textAnswerFileName',
    label: 'Text answer file name',
    max: MAX_TEXT_ANSWER_FILE_NAME_LENGTH,
    required: true,
  },
  {
    key: 'setupCommand',
    label: 'Setup command',
    max: MAX_SETUP_COMMAND_LENGTH,
    required: false,
  },
  { key: 'command', label: 'Command', max: MAX_COMMAND_LENGTH, required: true },
  {
    key: 'workingDir',
    label: 'Working directory',
    max: MAX_PATH_LENGTH,
    required: true,
  },
];

const BOOLEAN_FIELDS: ReadonlyArray<{
  key: string;
  label: string;
  required: boolean;
}> = [
  { key: 'unwrapSingleFolder', label: 'Unwrap single folder', required: true },
  { key: 'recordActivity', label: 'Record activity', required: false },
  { key: 'recordFileOpens', label: 'Record file opens', required: false },
];

/** Every field a grader config has. Anything else in a config is refused. */
export const GRADER_CONFIG_FIELDS: readonly string[] = [
  ...STRING_FIELDS.map((field) => field.key),
  ...BOOLEAN_FIELDS.map((field) => field.key),
  'image',
  'networkAccess',
  'timeoutSeconds',
  'memoryMb',
];

function isMissing(value: unknown): boolean {
  return value === undefined || value === null;
}

function checkWholeNumber(
  errors: string[],
  value: unknown,
  label: string,
  min: number,
  unit: string,
): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    errors.push(`${label} must be a whole number of ${unit}`);
    return null;
  }
  if (value < min) {
    errors.push(`${label} must be at least ${min} ${unit}`);
    return null;
  }
  return value;
}

/**
 * Every rule a grader config must pass before it is saved or used, wherever it comes from:
 * the website's API, an imported file, or the desktop app. Returns each problem found, so
 * the teacher can fix them all at once; an empty list means the config is valid.
 *
 * Problems come in a fixed order: field values, then paths, then platform limits, then the
 * name. A config the API already accepted field by field gets the same messages, in the
 * same order, as it did before this function existed.
 */
export function validateGraderConfig(
  values: GraderConfigInput,
  limits: GraderLimits,
): string[] {
  const errors: string[] = [];

  // Same wording as the API's own check for unknown fields
  for (const key of Object.keys(values)) {
    if (!GRADER_CONFIG_FIELDS.includes(key)) {
      errors.push(`property ${key} should not exist`);
    }
  }

  for (const field of STRING_FIELDS) {
    const value = values[field.key];
    if (isMissing(value)) {
      if (field.required) errors.push(`${field.label} is required`);
      continue;
    }
    if (typeof value !== 'string') {
      errors.push(`${field.label} must be text`);
      continue;
    }
    if (value.length > field.max) {
      errors.push(`${field.label} must be at most ${field.max} characters`);
    }
  }

  for (const field of BOOLEAN_FIELDS) {
    const value = values[field.key];
    if (value === undefined) {
      if (field.required) errors.push(`${field.label} is required`);
    } else if (typeof value !== 'boolean') {
      errors.push(`${field.label} must be true or false`);
    }
  }

  const approved: readonly string[] = APPROVED_GRADER_IMAGES;
  if (typeof values.image !== 'string' || !approved.includes(values.image)) {
    errors.push(`Image must be one of: ${APPROVED_GRADER_IMAGES.join(', ')}`);
  }
  const networkValues: readonly unknown[] = Object.values(NetworkAccessEnum);
  if (!networkValues.includes(values.networkAccess)) {
    errors.push(
      `Network access must be one of: ${Object.values(NetworkAccessEnum).join(', ')}`,
    );
  }

  const timeout = checkWholeNumber(
    errors,
    values.timeoutSeconds,
    'Time limit',
    MIN_TIMEOUT_SECONDS,
    'seconds',
  );
  const memory = checkWholeNumber(
    errors,
    values.memoryMb,
    'Memory limit',
    MIN_MEMORY_MB,
    'MB',
  );

  // The path rules need every path as text; a missing or non-text one is reported above
  const inputFilePath = textOf(values.inputFilePath);
  const outputFilePath = textOf(values.outputFilePath);
  const studentDir = textOf(values.studentDir);
  const graderDir = textOf(values.graderDir);
  const textAnswerFileName = textOf(values.textAnswerFileName);
  const workingDir = textOf(values.workingDir);
  const report = values.reportFilePath;
  if (
    inputFilePath !== null &&
    outputFilePath !== null &&
    studentDir !== null &&
    graderDir !== null &&
    textAnswerFileName !== null &&
    workingDir !== null &&
    (isMissing(report) || typeof report === 'string')
  ) {
    for (const error of validateGraderConfigPaths({
      inputFilePath,
      outputFilePath,
      reportFilePath: textOf(report),
      studentDir,
      graderDir,
      textAnswerFileName,
      workingDir,
    })) {
      // The length and required checks above already report some of these
      if (!errors.includes(error)) errors.push(error);
    }
  }

  if (timeout !== null && timeout > limits.maxGraderTimeoutSeconds) {
    errors.push(
      `Time limit can be at most ${limits.maxGraderTimeoutSeconds} seconds (the platform maximum)`,
    );
  }
  if (memory !== null && memory > limits.maxGraderMemoryMb) {
    errors.push(
      `Memory limit can be at most ${limits.maxGraderMemoryMb} MB (the platform maximum)`,
    );
  }
  if (typeof values.name === 'string' && !values.name.trim()) {
    errors.push('Name is required');
  }

  return errors;
}

function textOf(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}
