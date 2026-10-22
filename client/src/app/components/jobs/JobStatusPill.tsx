import { JOB_RUN_STATUS_LABELS, type JobRunStatus } from './types';
import styles from '@/app/components/grading-runs/grading-runs.module.css';

const VARIANT: Record<JobRunStatus, string> = {
  RUNNING: styles.pillRunning,
  SUCCEEDED: styles.pillGraded,
  FAILED: styles.pillError,
};

/** The grading run status pill, with a job run's statuses. */
export function JobStatusPill({ status }: { status: JobRunStatus }) {
  return (
    <span className={`${styles.pill} ${VARIANT[status]}`}>
      <span className={styles.pillDot} aria-hidden="true" />
      {JOB_RUN_STATUS_LABELS[status]}
    </span>
  );
}
