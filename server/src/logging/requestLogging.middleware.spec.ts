import { EventEmitter } from 'events';
import type { NextFunction, Request, Response } from 'express';
import {
  ABORT_GRACE_MS,
  CLIENT_CLOSED_REQUEST,
  RequestLoggingMiddleware,
} from './requestLogging.middleware';
import { RequestLogModeEnum } from './enums/requestLogMode.enum';
import { currentLogContext } from './logContext';
import { type LoggingSettingsService } from './loggingSettings.service';
import { type LogWriter } from './logWriter.service';

function fakeRequest(method = 'POST', url = '/api/submissions?x=1'): Request {
  return {
    method,
    originalUrl: url,
    query: {},
    headers: {},
    body: { content: 'answer' },
    ip: '::1',
    is: () => false,
    get: () => undefined,
  } as unknown as Request;
}

function fakeResponse(finished: boolean, contentType?: string): Response {
  return Object.assign(new EventEmitter(), {
    statusCode: 200,
    writableFinished: finished,
    setHeader: vi.fn(),
    getHeader: () => contentType,
  }) as unknown as Response;
}

const SLOW_MS = 1000;

describe('RequestLoggingMiddleware', () => {
  const writeRequestLog = vi.fn();
  const writeRequestTiming = vi.fn();
  const writer = {
    writeRequestLog,
    writeRequestTiming,
  } as unknown as LogWriter;
  const settings = {
    cached: () =>
      Promise.resolve({
        requestLogMode: RequestLogModeEnum.ERRORS,
        slowRequestMs: SLOW_MS,
        logRetentionDays: 30,
        endpointLimits: new Map([
          ['GET /api/quick', { slowRequestMs: 50, flagOverMs: null }],
          ['GET /api/long', { slowRequestMs: 60_000, flagOverMs: null }],
          ['GET /api/flagged', { slowRequestMs: null, flagOverMs: 200 }],
        ]),
      }),
  } as unknown as LoggingSettingsService;
  const middleware = new RequestLoggingMiddleware(settings, writer);

  beforeEach(() => {
    writeRequestLog.mockClear();
    writeRequestTiming.mockClear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** Runs a request in ERRORS mode that ends (or is abandoned) after `waitMs`. */
  async function run(options: {
    req?: Request;
    finished: boolean;
    waitMs?: number;
    contentType?: string;
  }) {
    const res = fakeResponse(options.finished, options.contentType);
    const next: NextFunction = () => undefined;
    middleware.use(options.req ?? fakeRequest(), res, next);
    await vi.advanceTimersByTimeAsync(options.waitMs ?? 0);
    res.emit('close');
    await vi.advanceTimersByTimeAsync(ABORT_GRACE_MS);
  }

  it('times a quick successful request without logging it', async () => {
    await run({ finished: true, waitMs: 20 });
    expect(writeRequestLog).not.toHaveBeenCalled();
    expect(writeRequestTiming).toHaveBeenCalledTimes(1);
    expect(writeRequestTiming.mock.calls[0][0]).toMatchObject({
      method: 'POST',
      statusCode: 200,
      durationMs: 20,
    });
  });

  it('logs a slow request even though it succeeded', async () => {
    await run({ finished: true, waitMs: SLOW_MS });
    expect(writeRequestTiming).toHaveBeenCalledTimes(1);
    expect(writeRequestLog).toHaveBeenCalledTimes(1);
  });

  it.each([
    { route: '/api/quick', waitMs: 60, logged: true, flaggedOverMs: null },
    { route: '/api/long', waitMs: 9000, logged: false, flaggedOverMs: null },
    { route: '/api/flagged', waitMs: 150, logged: false, flaggedOverMs: null },
    // Kept even though the platform's slow limit is higher
    { route: '/api/flagged', waitMs: 250, logged: true, flaggedOverMs: 200 },
  ])(
    'uses the limits of $route for a request of $waitMs ms',
    async ({ route, waitMs, logged, flaggedOverMs }) => {
      const req = Object.assign(fakeRequest('GET', route), {
        route: { path: route },
      });
      await run({ req, finished: true, waitMs });
      expect(writeRequestTiming.mock.calls[0][0]).toMatchObject({
        flagged: flaggedOverMs !== null,
      });
      expect(writeRequestLog).toHaveBeenCalledTimes(logged ? 1 : 0);
      if (logged) {
        expect(writeRequestLog.mock.calls[0][0]).toMatchObject({
          flaggedOverMs,
        });
      }
    },
  );

  it('skips a request abandoned quickly, like a reload', async () => {
    await run({ finished: false, waitMs: 500 });
    expect(writeRequestTiming).not.toHaveBeenCalled();
    expect(writeRequestLog).not.toHaveBeenCalled();
  });

  it('records an abandoned request whose handler logs an error just after, as 499', async () => {
    let context: ReturnType<typeof currentLogContext>;
    // Abandoned quickly, but the handler errors during the grace period
    const res = fakeResponse(false);
    middleware.use(fakeRequest(), res, () => {
      context = currentLogContext();
    });
    res.emit('close');
    await vi.advanceTimersByTimeAsync(ABORT_GRACE_MS / 2);
    if (context) context.errorCount++;
    await vi.advanceTimersByTimeAsync(ABORT_GRACE_MS);

    expect(writeRequestLog).toHaveBeenCalledTimes(1);
    expect(writeRequestLog.mock.calls[0][0]).toMatchObject({
      path: '/api/submissions',
      statusCode: CLIENT_CLOSED_REQUEST,
      errorCount: 1,
    });
  });

  it('records a request the client gave up on after a long wait', async () => {
    await run({ finished: false, waitMs: SLOW_MS });
    expect(writeRequestLog).toHaveBeenCalledTimes(1);
    expect(writeRequestLog.mock.calls[0][0]).toMatchObject({
      statusCode: CLIENT_CLOSED_REQUEST,
    });
  });

  it("doesn't count live streams as slow", async () => {
    await run({
      req: fakeRequest('GET', '/api/labs/1/runs/2/output/stream'),
      finished: true,
      waitMs: SLOW_MS * 60,
      contentType: 'text/event-stream; charset=utf-8',
    });
    expect(writeRequestTiming).not.toHaveBeenCalled();
    expect(writeRequestLog).not.toHaveBeenCalled();
  });

  it("doesn't record abandoned reads of the logs themselves", async () => {
    await run({
      req: fakeRequest('GET', '/api/admin/logs/requests?limit=100'),
      finished: false,
      waitMs: SLOW_MS,
    });
    expect(writeRequestTiming).not.toHaveBeenCalled();
    expect(writeRequestLog).not.toHaveBeenCalled();
  });
});
