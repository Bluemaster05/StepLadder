import {
  Skeleton,
  SkeletonRegion,
  skeletonLineWidth,
  skeletonOrder,
  skeletonRows,
} from '@/app/components/skeleton';
import styles from './StudentGradesView.module.css';

/** The steps inside an opened assignment. How many there are is already known. */
export function StepLineSkeletons({ count }: { count: number }) {
  return (
    <SkeletonRegion label="Loading steps…">
      {skeletonRows(Math.max(1, count)).map((row) => (
        <div key={row} className={styles.step} style={skeletonOrder(row)}>
          <div className={styles.stepButton}>
            <span className={styles.stepOrder}>
              <Skeleton width="2ch" />
            </span>
            <span className={styles.stepName}>
              <Skeleton width={skeletonLineWidth(row)} />
            </span>
            <span className={styles.stepRight}>
              <span className={styles.stepAttempts}>
                <Skeleton width="10ch" />
              </span>
              <Skeleton variant="block" width="76px" height="22px" />
              <span className={styles.stepScore}>
                <Skeleton width="5ch" />
              </span>
              <Skeleton variant="block" width="18px" />
            </span>
          </div>
        </div>
      ))}
    </SkeletonRegion>
  );
}
