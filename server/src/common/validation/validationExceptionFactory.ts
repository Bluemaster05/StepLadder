import {
  type ArgumentMetadata,
  BadRequestException,
  Logger,
  ValidationPipe,
} from '@nestjs/common';
import type { ValidationError } from 'class-validator';
import { unstorableInputReason } from './storableInput';

const FIELD_LABELS: Record<string, string> = {
  title: 'Title',
  name: 'Name',
  due_date: 'Due date',
  course_id: 'Course',
  visableToStudents: 'Publish to students',
  step_progression_mode: 'Step progression mode',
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
  grader_config_id: 'Grader config',
  build_command: 'Build command',
  unlocked_attempts: 'Unlocked attempts',
  max_upload_mb: 'Max upload size',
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
  dockerImages: 'Docker images',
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
  url: 'URL',
  userId: 'User',
  courseId: 'Course',
  assignmentId: 'Assignment',
  stepId: 'Step',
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

function formatConstraint(
  property: string,
  constraintKey: string,
  rawMessage: string,
): string {
  // Whitelist errors arrive as `property foo should not exist`
  if (constraintKey === 'whitelistValidation') {
    return `Unexpected field "${property}".`;
  }

  // Keep explicit custom DTO messages verbatim (default class-validator messages always begin with `<property> `)
  const defaultPrefix = `${property} `;
  if (!rawMessage.startsWith(defaultPrefix)) {
    return rawMessage;
  }

  const label = humanizeFieldName(property);

  switch (constraintKey) {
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
      return `${label} must be a valid date.`;
    case 'isUrl':
      return `${label} must be a valid URL.`;
    case 'isInt':
      return `${label} must be a whole number.`;
    case 'isNumber':
      return `${label} must be a number.`;
    case 'isBoolean':
      return `${label} must be true or false.`;
    case 'isString':
      return `${label} must be text.`;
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

/** Collects and formats nested class-validator errors into readable sentences. */
export function formatValidationErrors(errors: ValidationError[]): string[] {
  const seen = new Set<string>();
  const messages: string[] = [];

  const visit = (error: ValidationError) => {
    if (error.constraints) {
      for (const [key, raw] of Object.entries(error.constraints)) {
        const formatted = formatConstraint(error.property, key, raw);
        if (formatted && !seen.has(formatted)) {
          seen.add(formatted);
          messages.push(formatted);
        }
      }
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

/** Answers 400 to input that would otherwise make validation, or a query later on, throw. */
class SafeValidationPipe extends ValidationPipe {
  private readonly pipeLogger = new Logger('ValidationPipe');

  override async transform(
    value: unknown,
    metadata: ArgumentMetadata,
  ): Promise<unknown> {
    // "custom" values, such as the current user or an uploaded file, are the server's own
    if (metadata.type !== 'custom') {
      const reason = unstorableInputReason(value);
      if (reason) throw new BadRequestException([reason]);
    }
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
  return new SafeValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (errors) =>
      new BadRequestException(formatValidationErrors(errors)),
  });
}
