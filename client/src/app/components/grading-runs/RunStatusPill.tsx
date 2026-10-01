import { RUN_STATUS_LABELS, type GradingStatus } from './types';
import styles from './grading-runs.module.css';

const VARIANT: Record<GradingStatus, string> = {
  QUEUED: styles.pillQueued,
  RUNNING: styles.pillRunning,
  AWAITING_REVIEW: styles.pillQueued,
  GRADED: styles.pillGraded,
  ERROR: styles.pillError,
};

export function RunStatusPill({ status }: { status: GradingStatus }) {
  return (
    <span className={`${styles.pill} ${VARIANT[status]}`}>
      <span className={styles.pillDot} aria-hidden="true" />
      {RUN_STATUS_LABELS[status]}
    </span>
  );
}
