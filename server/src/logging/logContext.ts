import { AsyncLocalStorage } from 'async_hooks';
import { type QueryStats } from '../performance/queryStats';
import { LogSourceEnum } from './enums/logSource.enum';

/** What the request log needs to know about a request once it finishes. */
export interface RequestAudit {
  // What the handler returned, serialized only if the request is saved
  responseBody?: unknown;
  error?: { name: string; message: string };
}

/**
 * Who is logging right now: the request or grading job the current code runs for.
 * Logs pick this up on their own, so nothing has to pass request ids around.
 */
export interface LogContext {
  source: LogSourceEnum;
  requestId?: string;
  // "POST /api/submissions", so a log can say which request it came from even when the request isn't saved
  request?: string;
  gradingRunId?: number;
  submissionId?: number;
  errorCount: number;
  warnCount: number;
  audit?: RequestAudit;
  // The database queries run for a request, added by QueryTimingLogger
  queries?: QueryStats;
}

const storage = new AsyncLocalStorage<LogContext>();

export function currentLogContext(): LogContext | undefined {
  return storage.getStore();
}

/** Runs background work that isn't part of whatever request happened to start it. */
export function runWithoutLogContext<T>(fn: () => T): T {
  return storage.exit(fn);
}

export function runWithLogContext<T>(context: LogContext, fn: () => T): T {
  return storage.run(context, fn);
}
