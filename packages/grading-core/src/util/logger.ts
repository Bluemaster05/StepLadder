/**
 * The logging the grading code needs. Nest's Logger already has this shape, so the server
 * passes its own; the desktop app can pass anything else.
 */
export interface GradingLogger {
  log(message: string): void;
  warn(message: string): void;
  error(message: string, stack?: string): void;
  debug(message: string): void;
}

export type LoggerFactory = (context: string) => GradingLogger;

function consoleLogger(context: string): GradingLogger {
  const prefix = `[${context}]`;
  return {
    log: (message) => console.log(prefix, message),
    warn: (message) => console.warn(prefix, message),
    error: (message, stack) =>
      stack === undefined
        ? console.error(prefix, message)
        : console.error(prefix, message, '\n', stack),
    debug: (message) => console.debug(prefix, message),
  };
}

let factory: LoggerFactory = consoleLogger;

/** Where the grading code's log lines go from now on. */
export function setLoggerFactory(next: LoggerFactory): void {
  factory = next;
}

/** Back to writing to the console. */
export function resetLoggerFactory(): void {
  factory = consoleLogger;
}

/**
 * A logger for one part of the grading code. It looks the factory up each time it logs, so
 * a module-level logger made before the app set its factory still logs through it.
 */
export function getLogger(context: string): GradingLogger {
  return {
    log: (message) => factory(context).log(message),
    warn: (message) => factory(context).warn(message),
    error: (message, stack) =>
      stack === undefined
        ? factory(context).error(message)
        : factory(context).error(message, stack),
    debug: (message) => factory(context).debug(message),
  };
}
