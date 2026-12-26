import {
  Skeleton,
  skeletonHeldClass,
  SkeletonRegion,
  skeletonLineWidth,
  skeletonOrder,
  skeletonRows,
} from '@/app/components/skeleton';
import styles from './GraderWorkspace.module.css';

/** The list of submissions on the left. */
export function QueueSkeleton() {
  return (
    <SkeletonRegion label="Loading submissions...">
      {skeletonRows(6).map((row) => (
        <div key={row} className={styles.row} style={skeletonOrder(row)}>
          <Skeleton variant="circle" width="34px" />
          <span className={styles.rowText}>
            <span className={styles.rowName}>
              <Skeleton width={skeletonLineWidth(row)} />
            </span>
            <span className={styles.rowStep}>
              <Skeleton width={skeletonLineWidth(row + 2)} />
            </span>
            <span className={styles.rowMeta}>
              <Skeleton variant="block" width="64px" height="22px" />
              <Skeleton width="16ch" />
            </span>
          </span>
        </div>
      ))}
    </SkeletonRegion>
  );
}

/** A label with buttons under it: the student's steps, or their attempts. */
function HistorySkeleton({ chips }: { chips: number }) {
  return (
    <div className={styles.historyBlock}>
      <p className={styles.eyebrow}>
        <Skeleton width="14ch" />
      </p>
      <div className={styles.chips}>
        {skeletonRows(chips).map((chip) => (
          <Skeleton key={chip} variant="block" width="96px" height="46px" />
        ))}
      </div>
    </div>
  );
}

/** A submission's steps and attempts, with the grading panel beside the one shown. */
export function AttemptSkeleton() {
  return (
    <SkeletonRegion label="Loading attempts...">
      <HistorySkeleton chips={3} />
      <HistorySkeleton chips={1} />
      <div className={styles.detailBody}>
        <div className={styles.attemptColumn}>
          <Skeleton width="24ch" />
          <Skeleton variant="block" width="100%" height="240px" />
          <Skeleton width="70%" />
          <Skeleton width="54%" />
        </div>
        <div className={styles.attemptColumn} style={skeletonOrder(2)}>
          <Skeleton width="12ch" />
          <Skeleton variant="block" width="100%" height="40px" />
          <Skeleton variant="block" width="100%" height="120px" />
          <Skeleton variant="block" width="100%" height="40px" />
        </div>
      </div>
    </SkeletonRegion>
  );
}

/** The pane on the right before the first submission is known. */
export function SubmissionSkeleton() {
  return (
    <div className={styles.detail}>
      <div className={`${styles.studentHead} ${skeletonHeldClass}`} aria-hidden="true">
        <Skeleton variant="circle" width="34px" />
        <div className={styles.studentText}>
          <p className={styles.studentName}>
            <Skeleton width="min(16ch, 80%)" />
          </p>
          <p className={styles.studentEmail}>
            <Skeleton width="min(26ch, 90%)" />
          </p>
          <p className={styles.studentStep}>
            <Skeleton width="min(34ch, 100%)" />
          </p>
        </div>
      </div>
      <AttemptSkeleton />
    </div>
  );
}
