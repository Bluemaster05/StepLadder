import { vi, type Mock } from 'vitest';
import {
  type GradingLogger,
  resetLoggerFactory,
  setLoggerFactory,
} from '../util/logger';

export interface CapturedLogs {
  log: Mock<GradingLogger['log']>;
  warn: Mock<GradingLogger['warn']>;
  error: Mock<GradingLogger['error']>;
  debug: Mock<GradingLogger['debug']>;
}

/** Sends the grading code's log lines to mocks until resetLoggerFactory() is called. */
export function captureLogs(): CapturedLogs {
  const logs: CapturedLogs = {
    log: vi.fn<GradingLogger['log']>(),
    warn: vi.fn<GradingLogger['warn']>(),
    error: vi.fn<GradingLogger['error']>(),
    debug: vi.fn<GradingLogger['debug']>(),
  };
  setLoggerFactory(() => logs);
  return logs;
}

export { resetLoggerFactory };
