import {
  ArgumentsHost,
  Catch,
  ConflictException,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import {
  DeadlockException,
  ForeignKeyConstraintViolationException,
  UniqueConstraintViolationException,
} from '@mikro-orm/core';
import { isUnavailable } from '../common/functions/isUnavailable';
import { currentLogContext } from './logContext';

interface ErrorResponse {
  status: number;
  body: object;
}

interface HttpErrorLike extends Error {
  statusCode: number;
  expose: boolean;
  type?: unknown;
  limit?: unknown;
}

// Errors from "http-errors" (e.g. csrf-csrf's 403 or body-parser's 400/413) carry their own status
function isHttpError(err: unknown): err is HttpErrorLike {
  return (
    err instanceof Error &&
    'statusCode' in err &&
    typeof err.statusCode === 'number' &&
    'expose' in err &&
    typeof err.expose === 'boolean'
  );
}

/**
 * What to say when another request changed the same data at the same moment, which a check
 * before saving can't rule out: a row it needs was just deleted, or its twin just added.
 * Null for any other error.
 */
function conflictMessage(exception: unknown): string | null {
  if (exception instanceof ForeignKeyConstraintViolationException) {
    return 'A related item was just changed or deleted. Reload the page and try again.';
  }
  if (
    exception instanceof UniqueConstraintViolationException ||
    exception instanceof DeadlockException
  ) {
    return 'This change conflicts with a recent update. Reload the page and try again.';
  }
  return null;
}

function formatByteLimit(bytes: number): string {
  if (bytes >= 1024 * 1024 && bytes % (1024 * 1024) === 0) {
    return `${bytes / (1024 * 1024)} MB`;
  }
  if (bytes >= 1024 && bytes % 1024 === 0) {
    return `${bytes / 1024} KB`;
  }
  return `${bytes} bytes`;
}

/** Extracts a PostgreSQL SQLSTATE code from a driver error or its cause chain. */
function postgresErrorCode(err: unknown): string | undefined {
  let current: unknown = err;
  for (
    let depth = 0;
    depth < 4 && current && typeof current === 'object';
    depth++
  ) {
    const record = current as {
      code?: unknown;
      cause?: unknown;
      previous?: unknown;
    };
    if (typeof record.code === 'string' && /^[0-9A-Z]{5}$/.test(record.code)) {
      return record.code;
    }
    current = record.cause ?? record.previous;
  }
  return undefined;
}

function isPostgresDataError(err: unknown): boolean {
  return (
    !(err instanceof HttpException) &&
    postgresErrorCode(err)?.startsWith('22') === true
  );
}

function messageForSqlstate22(code: string): string {
  if (code === '22021') return 'Input contains an unsupported character.';
  if (code === '22003') return 'Number is out of range.';
  if (code === '22007' || code === '22008')
    return 'Invalid date or time value.';
  return 'Invalid input value.';
}

const PARSE_INT_PIPE_MESSAGE = 'Validation failed (numeric string is expected)';

function rewriteHttpExceptionBody(status: number, body: unknown): object {
  if (typeof body === 'object' && body !== null) {
    const record = body as Record<string, unknown>;
    if (status === 400 && record.message === PARSE_INT_PIPE_MESSAGE) {
      return { ...record, message: 'ID must be a whole number.' };
    }
    return body;
  }
  if (status === 400 && body === PARSE_INT_PIPE_MESSAGE) {
    return {
      statusCode: status,
      error: 'Bad Request',
      message: 'ID must be a whole number.',
    };
  }
  return { statusCode: status, message: body };
}

/** A clearer reply for a body the JSON or form parser refused; null for any other error. */
function bodyParserResponse(err: unknown): ErrorResponse | null {
  if (!isHttpError(err)) return null;
  if (err.type === 'entity.parse.failed') {
    return {
      status: HttpStatus.BAD_REQUEST,
      body: {
        statusCode: HttpStatus.BAD_REQUEST,
        error: 'Bad Request',
        message: 'Invalid JSON in request body.',
      },
    };
  }
  if (err.type === 'entity.too.large') {
    const limitText =
      typeof err.limit === 'number' && err.limit > 0
        ? ` (maximum is ${formatByteLimit(err.limit)})`
        : '';
    return {
      status: HttpStatus.PAYLOAD_TOO_LARGE,
      body: {
        statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
        error: 'Payload Too Large',
        message: `Request body is too large${limitText}.`,
      },
    };
  }
  return null;
}

/**
 * The status and body to reply with: Nest's defaults with clearer client errors, a 409 for
 * conflicting writes, and a 503 while the database is down or the disk is full.
 */
export function toErrorResponse(exception: unknown): ErrorResponse {
  // Nest wraps the parser's error in an HttpException and keeps the original as its cause
  const parserResponse = bodyParserResponse(
    exception instanceof HttpException ? exception.cause : exception,
  );
  if (parserResponse) return parserResponse;
  if (exception instanceof HttpException) {
    const res = exception.getResponse();
    const status = exception.getStatus();
    return {
      status,
      body: rewriteHttpExceptionBody(status, res),
    };
  }
  if (isHttpError(exception)) {
    return {
      status: exception.statusCode,
      body: { statusCode: exception.statusCode, message: exception.message },
    };
  }
  const conflict = conflictMessage(exception);
  if (conflict) {
    return {
      status: HttpStatus.CONFLICT,
      body: new ConflictException(conflict).getResponse() as object,
    };
  }
  if (isUnavailable(exception)) {
    return {
      status: HttpStatus.SERVICE_UNAVAILABLE,
      body: new ServiceUnavailableException(
        'StepLadder is temporarily unavailable. Try again in a moment.',
      ).getResponse() as object,
    };
  }
  // Safety net: PostgreSQL class 22 (Data Exception) means malformed or out-of-range input
  const pgCode = postgresErrorCode(exception);
  if (pgCode?.startsWith('22')) {
    return {
      status: HttpStatus.BAD_REQUEST,
      body: {
        statusCode: HttpStatus.BAD_REQUEST,
        error: 'Bad Request',
        message: messageForSqlstate22(pgCode),
      },
    };
  }
  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    body: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
    },
  };
}

/**
 * Replies to failed requests (see toErrorResponse), logs 5xx failures with their stack and
 * tells the request log what the request failed with. Client errors (4xx) aren't logged as
 * errors; a database conflict is a warning, since it may still be a missing check.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionsHandler');

  constructor(private readonly httpAdapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const { status, body } = toErrorResponse(exception);
    const name = exception instanceof Error ? exception.name : 'Error';
    const message =
      exception instanceof Error ? exception.message : String(exception);

    const audit = currentLogContext()?.audit;
    if (audit) {
      audit.error = { name, message };
      audit.responseBody = body;
    }
    if (status >= 500) {
      const stack = exception instanceof Error ? exception.stack : undefined;
      this.logger.error(`${name}: ${message}`, stack ?? message);
    } else if (isPostgresDataError(exception)) {
      // Validation should have caught it, or a query of ours is wrong
      this.logger.warn(`${name}: ${message}`);
    }

    if (conflictMessage(exception)) {
      this.logger.warn(`${name}: ${message}`);
    }

    const { httpAdapter } = this.httpAdapterHost;
    const response: unknown = host.getArgByIndex(1);
    if (!httpAdapter.isHeadersSent(response)) {
      httpAdapter.reply(response, body, status);
    } else {
      httpAdapter.end(response);
    }
  }
}
