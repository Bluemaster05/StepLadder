import { formatQueuePosition, isGradingDelayed } from '@/app/components/grading-status/types';
import { RUN_STATUS_LABELS, type GradingStatus } from './types';
import styles from './grading-runs.module.css';

const VARIANT: Record<GradingStatus, string> = {
  QUEUED: styles.pillQueued,
  RUNNING: styles.pillRunning,
  AWAITING_REVIEW: styles.pillQueued,
  GRADED: styles.pillGraded,
  ERROR: styles.pillError,
};

/** A run's status. A queued one shows its place in the queue instead, when that's known.
 * With `queuedAt` and `nowMs`, one its step's grading delay is holding back says so. */
export function RunStatusPill({
  status,
  queuePosition = null,
  queuedAt = null,
  nowMs = 0,
}: {
  status: GradingStatus;
  queuePosition?: number | null;
  queuedAt?: string | null;
  nowMs?: number;
}) {
  const delayedLabel = nowMs && isGradingDelayed({ status, queuedAt }, nowMs) ? 'Scheduled' : null;
  return (
    <span className={`${styles.pill} ${VARIANT[status]}`}>
      <span className={styles.pillDot} aria-hidden="true" />
      {delayedLabel ?? formatQueuePosition(queuePosition) ?? RUN_STATUS_LABELS[status]}
    </span>
  );
}
