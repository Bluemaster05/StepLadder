import { EventEmitter } from 'events';
import type { NextFunction, Request, Response } from 'express';
import {
  CLIENT_CLOSED_REQUEST,
  RequestLoggingMiddleware,
} from './requestLogging.middleware';
import { RequestLogModeEnum } from './enums/requestLogMode.enum';
import { type LoggingSettingsService } from './loggingSettings.service';
import { type LogWriter } from './logWriter.service';

function fakeRequest(): Request {
  return {
    method: 'POST',
    originalUrl: '/api/submissions?x=1',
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
  const next: NextFunction = vi.fn();

  beforeEach(() => writeRequestLog.mockClear());

  it('records a request the client abandoned, as 499, even in ERRORS mode', async () => {
    const res = fakeResponse(false);
    middleware.use(fakeRequest(), res, next);
    res.emit('close');
    await vi.waitFor(() => expect(writeRequestLog).toHaveBeenCalledTimes(1));
    expect(writeRequestLog.mock.calls[0][0]).toMatchObject({
      method: 'POST',
      path: '/api/submissions',
      statusCode: CLIENT_CLOSED_REQUEST,
    });
  });

  it('skips a successful request in ERRORS mode', async () => {
    const res = fakeResponse(true);
    middleware.use(fakeRequest(), res, next);
    res.emit('close');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(writeRequestLog).not.toHaveBeenCalled();
  });
});
