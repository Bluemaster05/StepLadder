import { Skeleton, SkeletonRegion, skeletonOrder, skeletonRows } from '@/app/components/skeleton';
import assignmentStyles from '@/app/components/assignment/AssignmentPage.module.css';
import styles from './Roster.module.css';

export interface RosterRowSkeletonsProps {
  label: string;
  /** Rows that open in place have no role on the right */
  isExpandable?: boolean;
}

/** People on a roster. */
export function RosterRowSkeletons({ label, isExpandable = false }: RosterRowSkeletonsProps) {
  return (
    <SkeletonRegion label={label}>
      {skeletonRows(8).map((row) => (
        <div key={row} className={`${assignmentStyles.stepCard} ${styles.row}`} style={skeletonOrder(row)}>
          <Skeleton variant="circle" width="38px" />
          <span className={styles.rowMain}>
            <span className={styles.rowTitle}>
              <Skeleton width={`${13 + (row % 3) * 3}ch`} />
            </span>
            <span className={styles.rowMeta}>
              <Skeleton width={`${20 + (row % 4) * 2}ch`} />
            </span>
          </span>
          {!isExpandable && (
            <span className={styles.rowRight}>
              <Skeleton variant="pill" width="76px" height="24px" />
            </span>
          )}
          <Skeleton variant="block" width="18px" />
        </div>
      ))}
    </SkeletonRegion>
  );
}
