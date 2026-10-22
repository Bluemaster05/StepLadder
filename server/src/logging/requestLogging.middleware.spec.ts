import { EventEmitter } from 'events';
import type { NextFunction, Request, Response } from 'express';
import {
  ABORT_GRACE_MS,
  CLIENT_CLOSED_REQUEST,
  RequestLoggingMiddleware,
  SLOW_ABORT_MS,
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

function fakeResponse(finished: boolean): Response {
  return Object.assign(new EventEmitter(), {
    statusCode: 200,
    writableFinished: finished,
    setHeader: vi.fn(),
  }) as unknown as Response;
}

describe('RequestLoggingMiddleware', () => {
  const writeRequestLog = vi.fn();
  const writer = { writeRequestLog } as unknown as LogWriter;
  const settings = {
    requestLogMode: () => Promise.resolve(RequestLogModeEnum.ERRORS),
  } as unknown as LoggingSettingsService;
  const middleware = new RequestLoggingMiddleware(settings, writer);

  beforeEach(() => {
    writeRequestLog.mockClear();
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
  }) {
    const res = fakeResponse(options.finished);
    const next: NextFunction = () => undefined;
    middleware.use(options.req ?? fakeRequest(), res, next);
    await vi.advanceTimersByTimeAsync(options.waitMs ?? 0);
    res.emit('close');
    await vi.advanceTimersByTimeAsync(ABORT_GRACE_MS);
  }

  it('skips a successful request', async () => {
    await run({ finished: true });
    expect(writeRequestLog).not.toHaveBeenCalled();
  });

  it('skips a request abandoned quickly, like a reload', async () => {
    await run({ finished: false, waitMs: 500 });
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
    await run({ finished: false, waitMs: SLOW_ABORT_MS });
    expect(writeRequestLog).toHaveBeenCalledTimes(1);
    expect(writeRequestLog.mock.calls[0][0]).toMatchObject({
      statusCode: CLIENT_CLOSED_REQUEST,
    });
  });

  it("doesn't record abandoned reads of the logs themselves", async () => {
    await run({
      req: fakeRequest('GET', '/api/admin/logs/requests?limit=100'),
      finished: false,
      waitMs: SLOW_ABORT_MS,
    });
    expect(writeRequestLog).not.toHaveBeenCalled();
  });
});
