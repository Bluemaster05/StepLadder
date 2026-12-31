import {
  Skeleton,
  skeletonHeldClass,
  SkeletonRegion,
  skeletonLineWidth,
  skeletonOrder,
  skeletonRows,
} from '@/app/components/skeleton';
import assignmentStyles from '@/app/components/assignment/AssignmentPage.module.css';
import styles from './GraderWorkspace.module.css';

/** A student's steps before they are known: an assignment with closed cards. */
export function StepCardsSkeleton() {
  return (
    <SkeletonRegion label="Loading student work...">
      <div className={styles.assignment}>
        <p className={styles.assignmentTitle}>
          <Skeleton width="min(20ch, 70%)" />
        </p>
        <div className={styles.cards}>
          {skeletonRows(4).map((row) => (
            <div key={row} className={`${assignmentStyles.stepCard} ${skeletonHeldClass}`} style={skeletonOrder(row)}>
              <div className={`${assignmentStyles.stepHeader} ${assignmentStyles.stepHeaderOnly}`}>
                <Skeleton variant="block" width="28px" height="28px" />
                <div className={assignmentStyles.stepHeading}>
                  <p className={assignmentStyles.stepTitle}>
                    <Skeleton width={skeletonLineWidth(row)} />
                  </p>
                  <p className={assignmentStyles.stepMeta}>
                    <Skeleton width="min(28ch, 90%)" />
                  </p>
                </div>
                <div className={assignmentStyles.stepRight}>
                  <Skeleton variant="pill" width="72px" height="24px" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </SkeletonRegion>
  );
}

/** Inside an opened step: the attempt, what was handed in, and the grade row. */
export function StepWorkSkeleton() {
  return (
    <SkeletonRegion label="Loading submission...">
      <div className={styles.work}>
        <div className={styles.attemptRow}>
          <Skeleton width="30ch" />
        </div>
        <Skeleton variant="block" width="100%" height="140px" />
        <div className={styles.gradeForm}>
          <div className={styles.gradeRow}>
            <Skeleton variant="block" width="104px" height="44px" />
            <div className={styles.feedbackField}>
              <Skeleton variant="block" width="100%" height="44px" />
            </div>
            <Skeleton variant="block" width="128px" height="44px" />
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}
