import { AsyncLocalStorage } from 'async_hooks';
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
}

const storage = new AsyncLocalStorage<LogContext>();

export function currentLogContext(): LogContext | undefined {
  return storage.getStore();
}

export function runWithLogContext<T>(context: LogContext, fn: () => T): T {
  return storage.run(context, fn);
}
