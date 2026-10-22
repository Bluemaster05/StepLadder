import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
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

/** The same status and body Nest's default filter sends. */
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
  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    body: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
    },
  };
}

/**
 * Replies to failed requests exactly like Nest's default filter, and also logs 5xx
 * failures with their stack and tells the request log what the request failed with.
 * Unlike the default, client errors (4xx) aren't logged as errors.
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

    const { httpAdapter } = this.httpAdapterHost;
    const response: unknown = host.getArgByIndex(1);
    if (!httpAdapter.isHeadersSent(response)) {
      httpAdapter.reply(response, body, status);
    } else {
      httpAdapter.end(response);
    }
  }
}
