import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import { isRole } from '../users/enums/role.enum';
import { QueryStats } from '../performance/queryStats';
import { LogSourceEnum } from './enums/logSource.enum';
import { RequestLogModeEnum } from './enums/requestLogMode.enum';
import { type LogContext, runWithLogContext } from './logContext';
import { LogWriter } from './logWriter.service';
import { endpointKey, LoggingSettingsService } from './loggingSettings.service';
import { REDACTED, redactHeaders, redactValue, serializeBody } from './redact';

export const REQUEST_ID_HEADER = 'X-Request-Id';
// Stored for requests the client gave up on before the response was sent (nginx's convention)
export const CLIENT_CLOSED_REQUEST = 499;
// How long an abandoned request's handler gets to log an error before the row is decided
export const ABORT_GRACE_MS = 2000;

// Passport sets user after this middleware runs, by the time the request finishes
type RequestWithUser = Request & { user?: unknown };

// Reading the logs would otherwise fill them in ALL mode, and skew the timings. Only reads are skipped,
// so changes to the log settings are recorded, and failed reads still are.
// The client polls /api/health every few seconds while it thinks the API is down.
const QUIET_GET_PREFIXES = [
  '/api/admin/logs',
  '/api/admin/performance',
  '/api/health',
];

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

// An upload link works for whoever has its code
function withoutSecrets(path: string): string {
  return path.replace(/^(\/api\/agent-uploads\/)[^/]+/i, `$1${REDACTED}`);
}

// Live output stays open for as long as the grader runs, which says nothing about speed.
// Agents' calls (POST /api/mcp) also answer as event streams, but end with the reply
function isLiveStream(req: Request, res: Response): boolean {
  const type = res.getHeader('content-type');
  return (
    req.method === 'GET' &&
    typeof type === 'string' &&
    type.startsWith('text/event-stream')
  );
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
 * when it finishes or the client leaves, if it was slow or flagged or the platform's request log
 * mode keeps it. How long it took is recorded in either mode (RequestTiming).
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
    const path = withoutSecrets(req.originalUrl.split('?')[0]);
    const queries = new QueryStats();
    const context: LogContext = {
      source: LogSourceEnum.API,
      requestId,
      request: `${req.method} ${path}`,
      errorCount: 0,
      warnCount: 0,
      audit: {},
      queries,
    };
    res.setHeader(REQUEST_ID_HEADER, requestId);
    // 'close' also fires when the client disconnects first, which 'finish' never does
    res.once('close', () => {
      queries.close();
      this.record(req, res, context, path, startedAt, queries).catch(
        (err: unknown) =>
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
    queries: QueryStats,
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
    const failed = statusCode >= 500 || context.errorCount > 0;
    const ignored = quiet || req.method === 'OPTIONS';
    if (ignored && !failed) return;

    const route = routePathOf(req);
    const { dbMs, count: queryCount } = queries;
    // The database may be why it failed, so a failed request is recorded even without the settings
    const settings = await this.settings.cached().catch((err: unknown) => {
      if (failed) return null;
      throw err;
    });
    const live = isLiveStream(req, res);
    const limits =
      route === null
        ? undefined
        : settings?.endpointLimits.get(endpointKey(req.method, route));
    const slowRequestMs = limits?.slowRequestMs ?? settings?.slowRequestMs;
    const flagOverMs = limits?.flagOverMs ?? null;
    const flagged = !live && flagOverMs !== null && durationMs >= flagOverMs;
    // Flagged requests are worth keeping whatever the slow limit is
    const slow =
      flagged ||
      (!live && slowRequestMs !== undefined && durationMs >= slowRequestMs);
    // Reloads and closed tabs abandon requests all the time. Counting those would make
    // endpoints look faster than they are, so only ones that were already slow count
    if (!ignored && !live && (!aborted || slow)) {
      this.writer.writeRequestTiming({
        createdAt: startedAt,
        method: req.method,
        route,
        statusCode,
        durationMs,
        dbMs,
        queryCount,
        flagged,
      });
    }
    if (
      !failed &&
      !slow &&
      settings?.requestLogMode !== RequestLogModeEnum.ALL
    ) {
      return;
    }

    const user = isJwtPayload(req.user) ? req.user : undefined;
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
      flaggedOverMs: flagged ? flagOverMs : null,
      dbMs,
      queryCount,
      slowestQueries: queryCount > 0 ? queries.slowest() : null,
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
