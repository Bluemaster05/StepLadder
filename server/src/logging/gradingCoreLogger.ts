import { Logger } from '@nestjs/common';
import { setLoggerFactory } from '@stepladder/grading-core';

/**
 * Sends the grading core's log lines through Nest's logger, so they reach the app log
 * with the request or grading run they belong to, like the server's own lines.
 */
export function useNestLoggerForGradingCore(): void {
  setLoggerFactory((context) => new Logger(context));
}
