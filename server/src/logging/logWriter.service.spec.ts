import { type EntityManager } from '@mikro-orm/postgresql';
import { type MockInstance } from 'vitest';
import { LogWriter, withoutNul } from './logWriter.service';
import { AppLog } from './entities/app-log.entity';
import { LogLevelEnum } from './enums/logLevel.enum';
import { LogSourceEnum } from './enums/logSource.enum';

const row = (message: string) => ({
  createdAt: new Date(),
  level: LogLevelEnum.ERROR,
  source: LogSourceEnum.API,
  message,
  processId: 'test:1',
});

describe('withoutNul', () => {
  it('drops NUL characters anywhere in a row and keeps dates', () => {
    const createdAt = new Date();
    expect(
      withoutNul({
        createdAt,
        message: 'a\u0000b',
        meta: { list: ['c\u0000'], ['k\u0000ey']: 1 },
      }),
    ).toEqual({ createdAt, message: 'ab', meta: { list: ['c'], key: 1 } });
  });
});

describe('LogWriter', () => {
  const insertMany = vi.fn();
  const insert = vi.fn();
  let writer: LogWriter;
  let stderr: MockInstance<typeof process.stderr.write>;

  beforeEach(() => {
    insertMany.mockReset().mockResolvedValue([]);
    insert.mockReset().mockResolvedValue(1);
    const em = { fork: () => ({ insertMany, insert }) };
    writer = new LogWriter(em as unknown as EntityManager);
    stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    stderr.mockRestore();
  });

  it('saves a batch in one insert', async () => {
    writer.writeAppLog(row('one'));
    writer.writeAppLog(row('two'));
    await writer.flush();
    expect(insertMany).toHaveBeenCalledTimes(1);
    expect(insertMany).toHaveBeenCalledWith(AppLog, [
      expect.objectContaining({ message: 'one' }),
      expect.objectContaining({ message: 'two' }),
    ]);
    expect(insert).not.toHaveBeenCalled();
  });

  it('falls back to one insert per row, so a bad row only loses itself', async () => {
    insertMany.mockRejectedValueOnce(new Error('batch rejected'));
    insert.mockImplementation((_entity: unknown, data: { message: string }) =>
      data.message === 'bad'
        ? Promise.reject(new Error('row rejected'))
        : Promise.resolve(1),
    );
    writer.writeAppLog(row('good'));
    writer.writeAppLog(row('bad'));
    writer.writeAppLog(row('also good'));
    await writer.flush();

    expect(insert).toHaveBeenCalledTimes(3);
    expect(stderr).toHaveBeenCalledTimes(1);
    expect(String(stderr.mock.calls[0][0])).toContain('row rejected');
  });
});
