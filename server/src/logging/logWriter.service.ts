import {
  Injectable,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { type EntityClass, type RequiredEntityData } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { AppLog } from './entities/app-log.entity';
import { RequestTiming } from '../performance/entities/request-timing.entity';
import { runWithoutLogContext } from './logContext';
import { RequestLog } from './entities/request-log.entity';

// Rows are saved in batches, at most this long after they were logged
const FLUSH_DELAY_MS = 1000;
const MAX_BATCH = 50;

export type AppLogRow = RequiredEntityData<AppLog>;
export type RequestLogRow = RequiredEntityData<RequestLog>;

export type RequestTimingRow = RequiredEntityData<RequestTiming>;

const registry: { writer?: LogWriter } = {};

/** The writer DbLogger saves to; undefined before the app has started. */
export function getLogWriter(): LogWriter | undefined {
  return registry.writer;
}

/**
 * Saves logs and request log rows to the database in the background, in batches, so
 * logging never makes a request wait. Saving a log can't itself be logged to the
 * database (that could loop), so failures only go to stderr.
 */
@Injectable()
export class LogWriter implements OnModuleInit, OnApplicationShutdown {
  private appLogs: AppLogRow[] = [];
  private requestLogs: RequestLogRow[] = [];
  private timings: RequestTimingRow[] = [];
  private timer?: NodeJS.Timeout;
  private readonly inFlight = new Set<Promise<void>>();

  constructor(private readonly em: EntityManager) {}

  onModuleInit() {
    registry.writer = this;
  }

  async onApplicationShutdown() {
    if (registry.writer === this) registry.writer = undefined;
    await this.flush();
  }

  writeAppLog(row: AppLogRow) {
    this.appLogs.push(row);
    this.schedule();
  }

  writeRequestLog(row: RequestLogRow) {
    this.requestLogs.push(row);
    this.schedule();
  }

  writeRequestTiming(row: RequestTimingRow) {
    this.timings.push(row);
    this.schedule();
  }

  private get pending(): number {
    return this.appLogs.length + this.requestLogs.length + this.timings.length;
  }

  /** Save everything logged so far, and wait for saves already under way. */
  async flush(): Promise<void> {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.pending > 0) {
      const appLogs = this.appLogs;
      const requestLogs = this.requestLogs;
      const timings = this.timings;
      this.appLogs = [];
      this.requestLogs = [];
      this.timings = [];
      // Saving isn't part of the request that happened to trigger it
      const save = runWithoutLogContext(() =>
        this.save(appLogs, requestLogs, timings),
      );
      this.inFlight.add(save);
      void save.finally(() => this.inFlight.delete(save));
    }
    await Promise.all(this.inFlight);
  }

  private schedule() {
    if (this.pending >= MAX_BATCH) {
      void this.flush();
      return;
    }
    if (!this.timer) {
      this.timer = setTimeout(() => void this.flush(), FLUSH_DELAY_MS);
      // A pending flush shouldn't keep the process alive; shutdown flushes anyway
      this.timer.unref();
    }
  }

  private async save(
    appLogs: AppLogRow[],
    requestLogs: RequestLogRow[],
    timings: RequestTimingRow[],
  ) {
    const em = this.em.fork();
    await insertAll(em, RequestLog, requestLogs, 'request log');
    await insertAll(em, AppLog, appLogs, 'log');
    await insertAll(em, RequestTiming, timings, 'request timing');
  }
}

/**
 * Postgres rejects NUL characters in text and jsonb, and they can arrive in a request
 * body or a log message. Only rows retried one at a time are cleaned, since NULs are rare.
 */
export function withoutNul<T>(value: T): T {
  return stripNul(value) as T;
}

function stripNul(value: unknown): unknown {
  if (typeof value === 'string') return value.replaceAll('\u0000', '');
  if (Array.isArray(value)) return value.map(stripNul);
  if (value === null || typeof value !== 'object' || value instanceof Date) {
    return value;
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [stripNul(key), stripNul(item)]),
  );
}

/**
 * Whether Postgres rejected a row's data: SQLSTATE class 22 (data exception, e.g. a NUL
 * in jsonb), 23 (integrity, e.g. its user was deleted before it was saved), or 08P01,
 * which is what a NUL in a text value gets ("invalid message format"). Anything else
 * (connection lost, timeout) would fail every row the same way.
 */
export function isRowError(err: unknown): boolean {
  const code = sqlStateOf(err);
  return code !== undefined && (/^2[23]/.test(code) || code === '08P01');
}

function sqlStateOf(err: unknown): string | undefined {
  const code: unknown =
    typeof err === 'object' && err !== null && 'code' in err
      ? err.code
      : undefined;
  return typeof code === 'string' ? code : undefined;
}

function describe(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  const code = sqlStateOf(err);
  return code ? `${message} (SQLSTATE ${code})` : message;
}

/**
 * Insert rows in one statement. If the database rejected a row's data, insert them one
 * at a time (NULs removed), so a bad row only loses itself and not the rest of the batch.
 * Other failures, like a lost connection, are reported once: retrying row by row would
 * fail the same way, and could save rows twice if the batch had in fact committed.
 */
async function insertAll<T extends object>(
  em: EntityManager,
  entity: EntityClass<T>,
  rows: RequiredEntityData<T>[],
  what: string,
) {
  if (rows.length === 0) return;
  try {
    await em.insertMany(entity, rows);
    return;
  } catch (err) {
    if (!isRowError(err)) {
      process.stderr.write(
        `Could not save ${rows.length} ${what} rows: ${describe(err)}\n`,
      );
      return;
    }
  }
  for (const row of rows) {
    try {
      await em.insert(entity, withoutNul(row));
    } catch (err) {
      process.stderr.write(`Could not save a ${what} row: ${describe(err)}\n`);
    }
  }
}
