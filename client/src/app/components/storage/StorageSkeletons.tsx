import { Skeleton, SkeletonRegion, skeletonOrder, skeletonRows } from '@/app/components/skeleton';
import { CounterSkeletons, PanelSkeleton } from '@/app/components/grading-runs/DetailSkeletons';
import styles from '@/app/components/grading-runs/grading-runs.module.css';
import storageStyles from './storage.module.css';

const LABEL = 'Loading storage...';

function TableSkeleton() {
  return (
    <div className={styles.section}>
      <p className={styles.sectionTitle}>
        <Skeleton width="16ch" />
      </p>
      <Skeleton variant="block" width="100%" height="220px" />
    </div>
  );
}

/** The platform's storage: two disk meters, the numbers under them, and the image table. */
export function StorageOverviewSkeleton() {
  return (
    <SkeletonRegion label={LABEL}>
      <div className={storageStyles.meters}>
        {skeletonRows(2).map((meter) => (
          <div key={meter} className={storageStyles.meter} style={skeletonOrder(meter)}>
            <div className={storageStyles.meterHeader}>
              <span className={storageStyles.meterTitle}>
                <Skeleton width="14ch" />
              </span>
              <span className={storageStyles.meterSummary}>
                <Skeleton width="26ch" />
              </span>
            </div>
            <Skeleton variant="pill" width="100%" height="12px" />
            <ul className={storageStyles.meterLegend}>
              <li>
                <Skeleton width="20ch" />
              </li>
              <li>
                <Skeleton width="16ch" />
              </li>
            </ul>
            <span className={storageStyles.meterLocation}>
              <Skeleton width="60%" />
            </span>
          </div>
        ))}
      </div>
      <CounterSkeletons count={3} />
      <TableSkeleton />
      <TableSkeleton />
    </SkeletonRegion>
  );
}

/** One person's storage: three numbers, two panels of sizes, and the tables. */
export function StorageUserSkeleton({ panelRows }: { panelRows: [number, number] }) {
  return (
    <SkeletonRegion label={LABEL}>
      <CounterSkeletons count={3} />
      <div className={`${styles.grid} ${styles.section}`}>
        {panelRows.map((rows, index) => (
          <PanelSkeleton key={index} facts={rows} />
        ))}
      </div>
      <TableSkeleton />
    </SkeletonRegion>
  );
}
