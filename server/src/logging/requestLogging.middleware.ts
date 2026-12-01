import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import { isRole } from '../users/enums/role.enum';
import { LogSourceEnum } from './enums/logSource.enum';
import { RequestLogModeEnum } from './enums/requestLogMode.enum';
import { type LogContext, runWithLogContext } from './logContext';
import { LogWriter } from './logWriter.service';
import { LoggingSettingsService } from './loggingSettings.service';
import { redactHeaders, redactValue, serializeBody } from './redact';

export const REQUEST_ID_HEADER = 'X-Request-Id';
// Stored for requests the client gave up on before the response was sent (nginx's convention)
export const CLIENT_CLOSED_REQUEST = 499;
// How long an abandoned request's handler gets to log an error before the row is decided
export const ABORT_GRACE_MS = 2000;
// An abandoned request counts as failed when the client had waited at least this long
export const SLOW_ABORT_MS = 10_000;

// Passport sets user after this middleware runs, by the time the request finishes
type RequestWithUser = Request & { user?: unknown };

// Reading the logs would otherwise fill them in ALL mode. Only reads are skipped,
// so changes to the log settings are recorded, and failed reads still are.
// The client polls /api/health every few seconds while it thinks the API is down.
const QUIET_GET_PREFIXES = ['/api/admin/logs', '/api/health'];

const delay = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

function isJwtPayload(user: unknown): user is JwtPayload {
  return (
    typeof user === 'object' &&
    user !== null &&
    'id' in user &&
    typeof user.id === 'number' &&
    'email' in user &&
    typeof user.email === 'string'
  );
}

// The matched route's pattern, e.g. /api/submissions/:id
function routePathOf(req: Request): string | null {
  const route: unknown = req.route;
  return typeof route === 'object' &&
    route !== null &&
    'path' in route &&
    typeof route.path === 'string'
    ? route.path
    : null;
}

/** The body as it arrived. Uploads keep only the file's name, type and size. */
function requestBodyOf(req: Request): string | null {
  if (req.is('multipart/form-data')) {
    const file = req.file;
    return serializeBody({
      fields: req.body as unknown,
      file: file
        ? {
            originalName: file.originalname,
            mimeType: file.mimetype,
            size: file.size,
          }
        : null,
    });
  }
  return serializeBody(req.body as unknown);
}

/**
 * Gives every API request an id and a log context, and saves it to the request log
 * when it finishes or the client leaves, if the platform's request log mode keeps it.
 * Runs before CSRF and auth, so requests they reject are recorded too.
 */
@Injectable()
export class RequestLoggingMiddleware implements NestMiddleware {
  constructor(
    private readonly settings: LoggingSettingsService,
    private readonly writer: LogWriter,
  ) {}

  use(req: RequestWithUser, res: Response, next: NextFunction) {
    const requestId = randomUUID();
    const startedAt = new Date();
    const path = req.originalUrl.split('?')[0];
    const context: LogContext = {
      source: LogSourceEnum.API,
      requestId,
      request: `${req.method} ${path}`,
      errorCount: 0,
      warnCount: 0,
      audit: {},
    };
    res.setHeader(REQUEST_ID_HEADER, requestId);
    // 'close' also fires when the client disconnects first, which 'finish' never does
    res.once('close', () => {
      this.record(req, res, context, path, startedAt).catch((err: unknown) =>
        process.stderr.write(
          `Could not record request ${requestId}: ${String(err)}\n`,
        ),
      );
    });
    runWithLogContext(context, next);
  }

  private async record(
    req: RequestWithUser,
    res: Response,
    context: LogContext,
    path: string,
    startedAt: Date,
  ) {
    const { requestId } = context;
    if (!requestId) return;
    const durationMs = Date.now() - startedAt.getTime();
    const aborted = !res.writableFinished;
    if (aborted) {
      // The handler may still be running: give it a moment, so an error it logs just
      // after the client left still counts (later ones still carry the request id)
      await delay(ABORT_GRACE_MS);
    }
    const quiet =
      req.method === 'GET' &&
      QUIET_GET_PREFIXES.some((prefix) => path.startsWith(prefix));
    const statusCode = aborted ? CLIENT_CLOSED_REQUEST : res.statusCode;
    // Reloads and closed tabs abandon requests all the time, so that alone isn't a
    // failure, unless the client waited long enough that it gave up on a slow request
    const slowAbort = aborted && !quiet && durationMs >= SLOW_ABORT_MS;
    const failed = statusCode >= 500 || context.errorCount > 0 || slowAbort;
    if (!failed) {
      if (req.method === 'OPTIONS' || quiet) return;
      if ((await this.settings.requestLogMode()) !== RequestLogModeEnum.ALL) {
        return;
      }
    }

    const user = isJwtPayload(req.user) ? req.user : undefined;
    const route = routePathOf(req);
    const query = redactValue(req.query);
    this.writer.writeRequestLog({
      requestId,
      createdAt: startedAt,
      method: req.method,
      path,
      route,
      query:
        query && typeof query === 'object' && Object.keys(query).length > 0
          ? { ...query }
          : null,
      statusCode,
      durationMs,
      user: user?.id ?? null,
      userEmail: user?.email ?? null,
      userRoles:
        user && Array.isArray(user.roles) ? user.roles.filter(isRole) : null,
      ip: req.ip ?? null,
      userAgent: req.get('user-agent') ?? null,
      requestHeaders: redactHeaders(req.headers),
      requestBody: requestBodyOf(req),
      responseBody: serializeBody(context.audit?.responseBody),
      errorName: context.audit?.error?.name ?? null,
      errorMessage: context.audit?.error?.message ?? null,
      errorCount: context.errorCount,
      warnCount: context.warnCount,
    });
  }
}
