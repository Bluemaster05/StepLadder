import { type MockInstance } from 'vitest';
import { DbLogger, parseLogArgs } from './dbLogger';
import { LogSourceEnum } from './enums/logSource.enum';
import { LogLevelEnum } from './enums/logLevel.enum';
import { type LogContext, runWithLogContext } from './logContext';
import { LogWriter } from './logWriter.service';

describe('parseLogArgs', () => {
  const stack = 'Error: boom\n    at thing (file.ts:1:2)';

  it('reads logger.error(message, stack, context)', () => {
    expect(parseLogArgs(['Failed', stack, 'Ctx'])).toEqual({
      message: 'Failed',
      stack,
      context: 'Ctx',
      params: [],
    });
  });

  it('treats a plain second argument as the stack', () => {
    expect(parseLogArgs(['Failed', 'not a stack', 'Ctx'])).toMatchObject({
      message: 'Failed',
      stack: 'not a stack',
      context: 'Ctx',
    });
  });

  it("ignores the undefined stack Nest passes when there wasn't one", () => {
    expect(parseLogArgs(['Failed', undefined, 'Ctx'])).toEqual({
      message: 'Failed',
      stack: undefined,
      context: 'Ctx',
      params: [],
    });
  });

  it('keeps the default context when none is passed', () => {
    expect(parseLogArgs(['Just a message'], 'Default')).toEqual({
      message: 'Just a message',
      stack: undefined,
      context: 'Default',
      params: [],
    });
  });

  it('takes message and stack from an Error', () => {
    const err = new Error('exploded');
    expect(parseLogArgs([err, 'Ctx'])).toMatchObject({
      message: 'exploded',
      stack: err.stack,
      context: 'Ctx',
    });
  });

  it('keeps other values as params', () => {
    expect(
      parseLogArgs(['Message', { jobId: 1 }, { more: true }, 'Ctx']),
    ).toMatchObject({ params: [{ jobId: 1 }, { more: true }], context: 'Ctx' });
  });

  it('stringifies non-string messages', () => {
    expect(parseLogArgs([{ a: 1 }]).message).toBe('{"a":1}');
  });
});

describe('DbLogger', () => {
  let writer: LogWriter;
  let writeAppLog: MockInstance<LogWriter['writeAppLog']>;

  beforeEach(() => {
    writer = new LogWriter({} as never);
    writer.onModuleInit();
    writeAppLog = vi.spyOn(writer, 'writeAppLog').mockImplementation(() => {});
  });

  afterEach(async () => {
    writeAppLog.mockRestore();
    await writer.onApplicationShutdown();
  });

  const quiet = () => {
    const logger = new DbLogger(LogSourceEnum.WORKER);
    logger.setLogLevels([]);
    return logger;
  };

  it('saves errors and warnings, not info', () => {
    const logger = quiet();
    logger.log('hello');
    logger.warn('careful', 'Ctx');
    logger.error('broke', 'Error: x\n    at y (z.ts:1:1)', 'Ctx');
    expect(writeAppLog).toHaveBeenCalledTimes(2);
    expect(writeAppLog.mock.calls[0][0]).toMatchObject({
      level: LogLevelEnum.WARN,
      source: LogSourceEnum.WORKER,
      context: 'Ctx',
      message: 'careful',
    });
    expect(writeAppLog.mock.calls[1][0]).toMatchObject({
      level: LogLevelEnum.ERROR,
      stack: 'Error: x\n    at y (z.ts:1:1)',
    });
  });

  it('tags logs with the current context and counts them', () => {
    const context: LogContext = {
      source: LogSourceEnum.API,
      requestId: 'req-1',
      request: 'GET /api/x',
      gradingRunId: 7,
      submissionId: 3,
      errorCount: 0,
      warnCount: 0,
    };
    const logger = quiet();
    runWithLogContext(context, () => {
      logger.error('broke');
      logger.warn('careful');
    });
    expect(context).toMatchObject({ errorCount: 1, warnCount: 1 });
    expect(writeAppLog.mock.calls[0][0]).toMatchObject({
      source: LogSourceEnum.API,
      requestId: 'req-1',
      gradingRunId: 7,
      submissionId: 3,
      meta: { request: 'GET /api/x' },
    });
  });

  it('stores extras JSON-safe and redacted', () => {
    const cyclic: Record<string, unknown> = { password: 'p' };
    cyclic.self = cyclic;
    quiet().error('broke', { password: 'p', ok: 1 }, cyclic, 'Ctx');
    const { meta } = writeAppLog.mock.calls[0][0];
    expect(meta).toMatchObject({
      params: [{ password: '[redacted]', ok: 1 }, expect.anything()],
    });
    expect(JSON.stringify(meta)).not.toContain('"p"');
  });
});
