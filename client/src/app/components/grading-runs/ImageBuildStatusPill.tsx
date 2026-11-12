import type { GraderImageBuildStatus } from '@/lib/api/grader-images.api';
import styles from './grading-runs.module.css';

const VARIANT: Record<GraderImageBuildStatus, string> = {
  QUEUED: styles.pillQueued,
  BUILDING: styles.pillRunning,
  READY: styles.pillGraded,
  FAILED: styles.pillError,
};

export const IMAGE_BUILD_STATUS_LABELS: Record<GraderImageBuildStatus, string> = {
  QUEUED: 'Queued',
  BUILDING: 'Building',
  READY: 'Ready',
  FAILED: 'Failed',
};

/** A setup or grader image's build status, in the same pill as a run's status. */
export function ImageBuildStatusPill({ status }: { status: GraderImageBuildStatus | null }) {
  if (status === null) {
    return (
      <span className={styles.pill}>
        <span className={styles.pillDot} aria-hidden="true" />
        Not built yet
      </span>
    );
  }
  return (
    <span className={`${styles.pill} ${VARIANT[status]}`}>
      <span className={styles.pillDot} aria-hidden="true" />
      {IMAGE_BUILD_STATUS_LABELS[status]}
    </span>
  );
}
