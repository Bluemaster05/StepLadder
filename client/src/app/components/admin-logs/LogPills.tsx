import runStyles from '@/app/components/grading-runs/grading-runs.module.css';
import { LOG_LEVEL_LABELS, formatRequestDuration, type LogLevel } from './types';
import styles from './admin-logs.module.css';

// Same pill as grading run statuses, so levels and statuses read the same way
const LEVEL_VARIANT: Record<LogLevel, string> = {
  FATAL: `${runStyles.pillError} ${styles.pillFatal}`,
  ERROR: runStyles.pillError,
  WARN: styles.pillWarn,
  INFO: runStyles.pillGraded,
  DEBUG: runStyles.pillQueued,
};

export function LogLevelPill({ level }: { level: LogLevel }) {
  return (
    <span className={`${runStyles.pill} ${LEVEL_VARIANT[level]}`}>
      <span className={runStyles.pillDot} aria-hidden="true" />
      {LOG_LEVEL_LABELS[level]}
    </span>
  );
}

function statusVariant(statusCode: number): string {
  if (statusCode >= 500) return runStyles.pillError;
  if (statusCode >= 400) return styles.pillWarn;
  if (statusCode >= 300) return runStyles.pillQueued;
  return runStyles.pillGraded;
}

/** Marks a request that reached the flag limit its endpoint had. */
export function FlaggedPill({ overMs }: { overMs: number | null }) {
  if (overMs === null) return null;
  return (
    <span
      className={`${runStyles.pill} ${styles.pillWarn}`}
      title={`Reached this endpoint's flag limit of ${formatRequestDuration(overMs)}`}
    >
      <span className={runStyles.pillDot} aria-hidden="true" />
      Flagged
    </span>
  );
}

export function StatusCodePill({ statusCode }: { statusCode: number }) {
  return (
    <span className={`${runStyles.pill} ${statusVariant(statusCode)}`}>
      <span className={runStyles.pillDot} aria-hidden="true" />
      {statusCode}
    </span>
  );
}
