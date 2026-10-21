import {
  Injectable,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { type EntityClass, type RequiredEntityData } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { AppLog } from './entities/app-log.entity';
import { RequestLog } from './entities/request-log.entity';

// Rows are saved in batches, at most this long after they were logged
const FLUSH_DELAY_MS = 1000;
const MAX_BATCH = 50;

export type AppLogRow = RequiredEntityData<AppLog>;
export type RequestLogRow = RequiredEntityData<RequestLog>;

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

  /** Save everything logged so far, and wait for saves already under way. */
  async flush(): Promise<void> {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.appLogs.length > 0 || this.requestLogs.length > 0) {
      const appLogs = this.appLogs;
      const requestLogs = this.requestLogs;
      this.appLogs = [];
      this.requestLogs = [];
      const save = this.save(appLogs, requestLogs);
      this.inFlight.add(save);
      void save.finally(() => this.inFlight.delete(save));
    }
    await Promise.all(this.inFlight);
  }

  private schedule() {
    if (this.appLogs.length + this.requestLogs.length >= MAX_BATCH) {
      void this.flush();
      return;
    }
    if (!this.timer) {
      this.timer = setTimeout(() => void this.flush(), FLUSH_DELAY_MS);
      // A pending flush shouldn't keep the process alive; shutdown flushes anyway
      this.timer.unref();
    }
  }

  private async save(appLogs: AppLogRow[], requestLogs: RequestLogRow[]) {
    const em = this.em.fork();
    await insertAll(em, RequestLog, requestLogs.map(withoutNul), 'request log');
    await insertAll(em, AppLog, appLogs.map(withoutNul), 'log');
  }
}

/**
 * Postgres rejects NUL characters in text and jsonb, and they can arrive in a request
 * body or a log message. Dropping them keeps one odd row from failing its batch.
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
 * Insert rows in one statement. If that fails, insert them one at a time, so a row the
 * database still rejects only loses itself and not the rest of the batch.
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
  } catch {
    // Find the bad rows below
  }
  for (const row of rows) {
    try {
      await em.insert(entity, row);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      process.stderr.write(`Could not save a ${what} row: ${reason}\n`);
    }
  }
}
