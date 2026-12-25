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

// Errors from "http-errors" (e.g. csrf-csrf's 403) carry their own status
function isHttpError(
  err: unknown,
): err is Error & { statusCode: number; expose: boolean } {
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

/**
 * The status and body to reply with: Nest's defaults, except a 409 for conflicting writes
 * and a 503 while the database is down or the disk is full.
 */
export function toErrorResponse(exception: unknown): ErrorResponse {
  if (exception instanceof HttpException) {
    const res = exception.getResponse();
    const status = exception.getStatus();
    return {
      status,
      body:
        typeof res === 'object' && res !== null
          ? res
          : { statusCode: status, message: res },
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
