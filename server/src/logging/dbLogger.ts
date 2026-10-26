import { ConsoleLogger } from '@nestjs/common';
import * as os from 'os';
import { LogLevelEnum } from './enums/logLevel.enum';
import { LogSourceEnum } from './enums/logSource.enum';
import { currentLogContext } from './logContext';
import { getLogWriter } from './logWriter.service';
import { redactValue } from './redact';

// hostname:pid, so a log or job run says which process it came from
export const PROCESS_ID = `${os.hostname()}:${process.pid}`;
const MAX_MESSAGE_CHARS = 8 * 1024;
const MAX_STACK_CHARS = 16 * 1024;

const STACK_FORMAT = /^(.)+\n\s+at .+:\d+:\d+/;

/** The message, stack and extras from a Nest logger call, e.g. logger.error(msg, stack, context). */
export function parseLogArgs(
  args: unknown[],
  defaultContext?: string,
): {
  message: string;
  stack?: string;
  context?: string;
  params: unknown[];
} {
  // Nest pads a missing stack with undefined (logger.error(msg) arrives as [msg, undefined, context]),
  // so undefined extras mean "not passed"
  const [head, ...tail] = args;
  const rest = [head, ...tail.filter((arg) => arg !== undefined)];
  let context = defaultContext;
  // Logger instances append their context as the last argument
  const last = rest.at(-1);
  if (rest.length > 1 && typeof last === 'string' && !STACK_FORMAT.test(last)) {
    context = last;
    rest.pop();
  }
  let stack: string | undefined;
  // logger.error(message, stack): the second argument is the stack, even when it's just a reason
  const second = rest[1];
  if (rest.length === 2 && typeof second === 'string') {
    stack = second;
    rest.pop();
  }

  const [first, ...params] = rest;
  let message: string;
  if (first instanceof Error) {
    message = first.message;
    stack ??= first.stack;
  } else if (typeof first === 'string') {
    message = first;
  } else {
    message = safeStringify(first);
  }
  for (const param of params) {
    if (param instanceof Error) stack ??= param.stack ?? param.message;
  }
  return {
    message,
    stack,
    context,
    params: params.filter((param) => !(param instanceof Error)),
  };
}

// Extras go in a JSON column, so they must survive a JSON round trip (no cycles, no secrets)
function toStorable(value: unknown): unknown {
  try {
    return JSON.parse(JSON.stringify(redactValue(value)) ?? 'null');
  } catch {
    return String(value);
  }
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

/**
 * The app's Nest logger: prints like the default one, and also saves warnings and
 * errors to the app log, tagged with the request or grading job they happened in.
 */
export class DbLogger extends ConsoleLogger {
  constructor(private readonly source: LogSourceEnum) {
    super();
  }

  override error(message: unknown, ...optionalParams: unknown[]) {
    super.error(message, ...optionalParams);
    this.save(LogLevelEnum.ERROR, [message, ...optionalParams]);
  }

  override warn(message: unknown, ...optionalParams: unknown[]) {
    super.warn(message, ...optionalParams);
    this.save(LogLevelEnum.WARN, [message, ...optionalParams]);
  }

  override fatal(message: unknown, ...optionalParams: unknown[]) {
    super.fatal(message, ...optionalParams);
    this.save(LogLevelEnum.FATAL, [message, ...optionalParams]);
  }

  private save(level: LogLevelEnum, args: unknown[]) {
    const writer = getLogWriter();
    const context = currentLogContext();
    if (context) {
      if (level === LogLevelEnum.WARN) context.warnCount++;
      else context.errorCount++;
    }
    if (!writer) return;

    const parsed = parseLogArgs(args, this.context);
    const meta: Record<string, unknown> = {};
    if (context?.request) meta.request = context.request;
    if (parsed.params.length > 0) meta.params = parsed.params.map(toStorable);

    writer.writeAppLog({
      createdAt: new Date(),
      level,
      source: context?.source ?? this.source,
      context: parsed.context ?? null,
      message: parsed.message.slice(0, MAX_MESSAGE_CHARS),
      stack: parsed.stack?.slice(0, MAX_STACK_CHARS) ?? null,
      meta: Object.keys(meta).length > 0 ? meta : null,
      requestId: context?.requestId ?? null,
      gradingRunId: context?.gradingRunId ?? null,
      submissionId: context?.submissionId ?? null,
      processId: PROCESS_ID,
    });
  }
}
