import {
  type ArgumentMetadata,
  BadRequestException,
  Logger,
  ValidationPipe,
} from '@nestjs/common';
import type { ValidationError } from 'class-validator';
import { TOO_DEEP, unstorableInputReason } from './storableInput';

const FIELD_LABELS: Record<string, string> = {
  title: 'Title',
  name: 'Name',
  due_date: 'Due date',
  dueDate: 'Due date',
  open_date: 'Open date',
  beforeOpen: 'Before it opens',
  extraAttempts: 'Extra attempts',
  course_id: 'Course',
  visableToStudents: 'Publish to students',
  step_progression_mode: 'Step progression mode',
  instructions: 'Instructions',
  instructions_format: 'Instructions format',
  sequence_number: 'Sequence number',
  firstName: 'First name',
  lastName: 'Last name',
  newEmail: 'New email',
  currentPassword: 'Current password',
  newPassword: 'New password',
  is_draft: 'Draft status',
  step_html: 'Step instructions',
  step_rich_text: 'Step instructions',
  content_type: 'Content format',
  grading_notes: 'Grading notes',
  grading_notes_format: 'Grading notes format',
  max_attempts: 'Maximum attempts',
  min_score: 'Passing score',
  completion_criterion: 'Completion rule',
  grade_policy: 'Grade policy',
  grader_config_id: 'Grader config',
  build_command: 'Build command',
  unlocked_attempts: 'Unlocked attempts',
  max_upload_mb: 'Max upload size',
  resubmit_cooldown_minutes: 'Resubmission cooldown',
  grading_delay_minutes: 'Grading delay',
  similarity_check_enabled: 'Similarity checking',
  similarity_boilerplate_percent: 'Starter code cutoff',
  similarity_threshold_percent: 'Similarity threshold',
  submission_type_id: 'Submission type',
  grading_type_id: 'Grading type',
  assignment_id: 'Assignment',
  step_id: 'Step',
  feedback_html: 'Feedback',
  timeoutSeconds: 'Time limit',
  memoryMb: 'Memory limit',
  inputFilePath: 'Input file path',
  outputFilePath: 'Output file path',
  reportFilePath: 'Report file path',
  workingDir: 'Working directory',
  graderDir: 'Grader folder',
  studentDir: 'Student folder',
  textAnswerFileName: 'Text answer file name',
  setupCommand: 'Setup command',
  unwrapSingleFolder: 'Unwrap single folder',
  recordActivity: 'Record activity',
  recordFileOpens: 'Record file opens',
  allowDocker: 'Allow Docker',
  dockerImages: 'Docker images',
  // COPY-AUDIT: claude-opus
  shareSubmission: 'Share submission',
  studentNetwork: 'Student network',
  studentMemoryMb: 'Student memory limit',
  maxGraderTimeoutSeconds: 'Max grader time limit',
  maxGraderMemoryMb: 'Max grader memory',
  maxUploadMb: 'Max upload size',
  maxBuildSeconds: 'Max build time',
  maxBuildMemoryMb: 'Max build memory',
  maxImageMb: 'Max image size',
  maxSandboxSessions: 'Max sandbox sessions',
  gradingConcurrency: 'Grading concurrency',
  sandboxConcurrency: 'Sandbox concurrency',
  graderCpuLimit: 'Grader CPU limit',
  sandboxShellEnabled: 'Sandbox shell enabled',
  agentAccessEnabled: 'Agent access enabled',
  requestLogMode: 'Request log mode',
  logRetentionDays: 'Log retention days',
  slowRequestMs: 'Slow request limit',
  flagOverMs: 'Flag limit',
  minDurationMs: 'Minimum duration',
  fromAddress: 'From address',
  fromName: 'From name',
  timeZone: 'Time zone',
  expiresInDays: 'Expiration',
  buildCommand: 'Build command',
  totalPoints: 'Total points',
  textContent: 'Sample answer',
  expectedScore: 'Expected score',
  stepTitle: 'Step title',
  configName: 'Config name',
  configId: 'Grader config',
  fromConfigId: 'Source config',
  sampleId: 'Sample',
  sampleIds: 'Samples',
  gradingRunId: 'Grading run',
  requestId: 'Request ID',
  pageSize: 'Page size',
  url: 'URL',
  userId: 'User',
  courseId: 'Course',
  assignmentId: 'Assignment',
  stepId: 'Step',
  roles: 'Roles',
  emails: 'Emails',
  settings: 'Settings',
};

/** Turns a DTO property name like `due_date` or `firstName` into a readable label. */
export function humanizeFieldName(property: string): string {
  if (FIELD_LABELS[property]) return FIELD_LABELS[property];
  const spaced = property
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim()
    .toLowerCase();
  if (!spaced) return 'Field';
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function formatNumber(raw: string): string {
  const num = Number(raw);
  if (!Number.isFinite(num)) return raw;
  return num.toLocaleString('en-US');
}

function ensurePeriod(message: string): string {
  const trimmed = message.trim();
  if (!trimmed) return trimmed;
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

function formatEachConstraint(
  label: string,
  constraintKey: string,
  rawMessage: string,
  eachPrefix: string,
): string {
  switch (constraintKey) {
    case 'isEnum':
    case 'isIn': {
      const match = rawMessage.match(/one of the following values: (.+)$/);
      if (match) return `${label} must only contain: ${match[1]}.`;
      break;
    }
    case 'isInt':
      return `${label} must only contain whole numbers.`;
    case 'isNumber':
      return `${label} must only contain numbers.`;
    case 'isPositive':
      return `${label} must only contain numbers greater than 0.`;
    case 'isString':
      return `${label} must only contain text.`;
    case 'max': {
      const match = rawMessage.match(
        /must not be greater than (-?\d+(?:\.\d+)?)/,
      );
      if (match) {
        return `${label} values must be at most ${formatNumber(match[1])}.`;
      }
      break;
    }
    case 'min': {
      const match = rawMessage.match(/must not be less than (-?\d+(?:\.\d+)?)/);
      if (match) {
        return `${label} values must be at least ${formatNumber(match[1])}.`;
      }
      break;
    }
    default:
      break;
  }

  const rest = rawMessage.slice(eachPrefix.length);
  return ensurePeriod(`Each value in ${label.toLowerCase()} ${rest}`);
}

function formatConstraint(
  property: string,
  constraintKey: string,
  rawMessage: string,
): string {
  // Whitelist errors arrive as `property foo should not exist`
  if (constraintKey === 'whitelistValidation') {
    return `Unexpected field "${property}".`;
  }

  const label = humanizeFieldName(property);

  if (constraintKey === 'nestedValidation') {
    return `${label} must be an object.`;
  }

  const eachPrefix = `each value in ${property} `;
  if (rawMessage.startsWith(eachPrefix)) {
    return formatEachConstraint(label, constraintKey, rawMessage, eachPrefix);
  }

  // Keep explicit custom DTO messages verbatim (default class-validator messages always begin with `<property> `)
  const defaultPrefix = `${property} `;
  if (!rawMessage.startsWith(defaultPrefix)) {
    return rawMessage;
  }

  switch (constraintKey) {
    case 'isDefined':
    case 'isNotEmpty':
      return `${label} is required.`;
    case 'maxLength': {
      const match = rawMessage.match(
        /shorter than or equal to (\d+) characters/,
      );
      if (match) {
        return `${label} must be ${formatNumber(match[1])} characters or fewer.`;
      }
      break;
    }
    case 'minLength': {
      const match = rawMessage.match(
        /longer than or equal to (\d+) characters/,
      );
      if (match) {
        const count = Number(match[1]);
        return count === 1
          ? `${label} is required.`
          : `${label} must be at least ${formatNumber(match[1])} characters.`;
      }
      break;
    }
    case 'isEmail':
      return `${label} must be a valid email address.`;
    case 'isIso8601':
    case 'isDate':
    case 'isValidDate':
    case 'isValidIsoDate':
      return `${label} must be a valid date.`;
    case 'isUrl':
      return `${label} must be a valid URL.`;
    case 'isUuid':
      return `${label} must be a valid UUID.`;
    case 'isInt':
      return `${label} must be a whole number.`;
    case 'isNumber':
      return `${label} must be a number.`;
    case 'isBoolean':
      return `${label} must be true or false.`;
    case 'isString':
      return `${label} must be text.`;
    case 'isArray':
      return `${label} must be a list.`;
    case 'isObject':
      return `${label} must be an object.`;
    case 'arrayNotEmpty':
      return `${label} must contain at least one item.`;
    case 'arrayMinSize': {
      const match = rawMessage.match(/at least (\d+) elements/);
      if (match) {
        const count = Number(match[1]);
        return `${label} must contain at least ${formatNumber(match[1])} ${count === 1 ? 'item' : 'items'}.`;
      }
      break;
    }
    case 'arrayMaxSize': {
      const match = rawMessage.match(/no more than (\d+) elements/);
      if (match) {
        const count = Number(match[1]);
        return `${label} must contain at most ${formatNumber(match[1])} ${count === 1 ? 'item' : 'items'}.`;
      }
      break;
    }
    case 'isPositive':
      return `${label} must be greater than 0.`;
    case 'min': {
      const match = rawMessage.match(/must not be less than (-?\d+(?:\.\d+)?)/);
      if (match) return `${label} must be at least ${formatNumber(match[1])}.`;
      break;
    }
    case 'max': {
      const match = rawMessage.match(
        /must not be greater than (-?\d+(?:\.\d+)?)/,
      );
      if (match) return `${label} must be at most ${formatNumber(match[1])}.`;
      break;
    }
    case 'isEnum':
    case 'isIn': {
      const match = rawMessage.match(/one of the following values: (.+)$/);
      if (match) return `${label} must be one of: ${match[1]}.`;
      break;
    }
    default:
      break;
  }

  const rest = rawMessage.slice(defaultPrefix.length);
  return ensurePeriod(`${label} ${rest}`);
}

const PRESENCE_CONSTRAINTS = new Set([
  'isDefined',
  'isNotEmpty',
  'arrayNotEmpty',
]);

const TYPE_CONSTRAINTS = new Set([
  'isObject',
  'nestedValidation',
  'isArray',
  'isString',
  'isBoolean',
  'isInt',
  'isNumber',
  'isDate',
  'isValidDate',
  'isValidIsoDate',
  'isIso8601',
  'isEmail',
  'isUrl',
  'isUuid',
  'isEnum',
  'isIn',
]);

/**
 * Picks the single most relevant failed constraint for one field so a missing
 * or mistyped value produces one clear message instead of a stack of redundant ones.
 */
function constraintPriority(key: string, value: unknown): number {
  if (key === 'whitelistValidation') return 0;
  if (value === undefined) {
    if (PRESENCE_CONSTRAINTS.has(key)) return 1;
    if (key === 'minLength') return 2;
    if (TYPE_CONSTRAINTS.has(key)) return 3;
    return 4;
  }
  if (value === '') {
    if (PRESENCE_CONSTRAINTS.has(key) || key === 'minLength') return 1;
    if (TYPE_CONSTRAINTS.has(key)) return 2;
    return 3;
  }
  if (TYPE_CONSTRAINTS.has(key)) return 1;
  if (PRESENCE_CONSTRAINTS.has(key)) return 2;
  return 3;
}

function pickPrimaryConstraint(
  error: ValidationError,
): [string, string] | null {
  if (!error.constraints) return null;
  const entries = Object.entries(error.constraints);
  if (entries.length === 0) return null;
  let best = entries[0];
  let bestScore = constraintPriority(best[0], error.value);
  for (let i = 1; i < entries.length; i++) {
    const score = constraintPriority(entries[i][0], error.value);
    if (score < bestScore) {
      best = entries[i];
      bestScore = score;
    }
  }
  return best;
}

/** Collects and formats nested class-validator errors into readable sentences. */
export function formatValidationErrors(errors: ValidationError[]): string[] {
  const seen = new Set<string>();
  const messages: string[] = [];

  const visit = (error: ValidationError) => {
    const primary = pickPrimaryConstraint(error);
    if (primary) {
      const formatted = formatConstraint(
        error.property,
        primary[0],
        primary[1],
      );
      if (formatted && !seen.has(formatted)) {
        seen.add(formatted);
        messages.push(formatted);
      }
      // If the container itself failed validation (e.g. non-object nested field),
      // skip child errors that only repeat the structural problem
      return;
    }
    if (error.children && error.children.length > 0) {
      for (const child of error.children) {
        visit(child);
      }
    }
  };

  for (const err of errors) {
    visit(err);
  }

  return messages.length > 0 ? messages : ['Invalid request data.'];
}

/** The problems that rule input out before validation: nesting, NULs and broken characters. */
export function unusableInput(value: unknown, rootField?: string): string[] {
  const reason = unstorableInputReason(value);
  // First, as looking for NULs in input nested too deeply would overflow the stack
  if (reason === null || reason === TOO_DEEP) return reason ? [reason] : [];
  // Names the field
  const nulErrors = findNulByteErrors(value, rootField);
  return nulErrors.length > 0 ? nulErrors : [reason];
}

/** Finds fields containing NUL bytes (`\0`), which PostgreSQL text columns reject. */
export function findNulByteErrors(
  value: unknown,
  rootField?: string,
): string[] {
  const seen = new Set<string>();
  const messages: string[] = [];
  const visited = new Set<object>();

  const record = (field: string | undefined) => {
    const label = field ? humanizeFieldName(field) : 'Input';
    const message = `${label} cannot contain NUL characters.`;
    if (!seen.has(message)) {
      seen.add(message);
      messages.push(message);
    }
  };

  const scan = (current: unknown, field: string | undefined) => {
    if (typeof current === 'string') {
      if (current.includes('\0')) {
        record(field);
      }
      return;
    }
    if (
      current === null ||
      typeof current !== 'object' ||
      current instanceof Date ||
      current instanceof Uint8Array ||
      Buffer.isBuffer(current)
    ) {
      return;
    }
    if (visited.has(current)) return;
    visited.add(current);

    if (Array.isArray(current)) {
      // Not for...of, which would walk every gap of a list with a huge index in it
      for (const item of Object.values(current)) {
        scan(item, field);
      }
      return;
    }

    for (const [key, entry] of Object.entries(current)) {
      if (key.includes('\0')) {
        const message = 'Field names cannot contain NUL characters.';
        if (!seen.has(message)) {
          seen.add(message);
          messages.push(message);
        }
      }
      scan(entry, key);
    }
  };

  scan(value, rootField);
  return messages;
}

/**
 * Why input can't be used whatever its DTO says. "custom" values, such as the current user
 * or an uploaded file, are the server's own.
 */
function inputRefusals(value: unknown, metadata: ArgumentMetadata): string[] {
  return metadata.type === 'custom' ? [] : unusableInput(value, metadata.data);
}

/** Answers 400 to input that would otherwise make validation, or a query later on, throw. */
class AppValidationPipe extends ValidationPipe {
  private readonly pipeLogger = new Logger('ValidationPipe');

  override async transform(
    value: unknown,
    metadata: ArgumentMetadata,
  ): Promise<unknown> {
    const refusals = inputRefusals(value, metadata);
    if (refusals.length > 0) throw new BadRequestException(refusals);
    try {
      return (await super.transform(value, metadata)) as unknown;
    } catch (err) {
      if (!(err instanceof TypeError)) throw err;
      // Converting input can throw, e.g. Number({ toString: 1 }). Logged in case the
      // mistake is in a DTO rather than in the request
      this.pipeLogger.warn(`Could not convert request data: ${err.stack}`);
      throw new BadRequestException(formatValidationErrors([]));
    }
  }
}

/** Shared global ValidationPipe used by main.ts and e2e tests. */
export function createValidationPipe(): ValidationPipe {
  return new AppValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (errors) =>
      new BadRequestException(formatValidationErrors(errors)),
  });
}
