import {
  Skeleton,
  SkeletonRegion,
  skeletonLineWidth,
  skeletonOrder,
  skeletonRows,
} from '@/app/components/skeleton';
import runStyles from '@/app/components/grading-runs/grading-runs.module.css';
import styles from './users.module.css';

export function UserRowSkeletons() {
  return (
    <SkeletonRegion label="Loading users...">
      <div className={styles.list}>
        {skeletonRows(8).map((row) => (
          <div key={row} className={styles.userRow} style={skeletonOrder(row)}>
            <Skeleton variant="circle" width="36px" />
            <span className={styles.userText}>
              <span className={styles.userName}>
                <Skeleton width={`${13 + (row % 3) * 3}ch`} />
              </span>
              <span className={styles.userEmail}>
                <Skeleton width={`${20 + (row % 4) * 2}ch`} />
              </span>
            </span>
            <Skeleton variant="block" width="82px" height="24px" />
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}

/** One account: the title and its fields, whose names are known. */
export function UserDetailSkeleton({ fieldLabels }: { fieldLabels: string[] }) {
  return (
    <SkeletonRegion label="Loading user...">
      <div className={runStyles.titleWrapper}>
        <div className={runStyles.titleRow}>
          <Skeleton variant="circle" width="36px" />
          <div className={runStyles.title}>
            <Skeleton width="14ch" />
          </div>
        </div>
      </div>
      <div className={runStyles.detailLayout}>
        <div className={runStyles.panel}>
          <p className={runStyles.sectionTitle}>Account</p>
          <dl className={styles.fieldList}>
            {fieldLabels.map((label, row) => (
              <div key={label} className={styles.fieldRow} style={skeletonOrder(row)}>
                <dt className={styles.fieldLabel}>{label}</dt>
                <dd className={styles.fieldValue}>
                  <Skeleton width={skeletonLineWidth(row + 3)} />
                </dd>
                <Skeleton variant="block" width="28px" />
              </div>
            ))}
          </dl>
        </div>
        <div className={runStyles.panel}>
          <p className={runStyles.sectionTitle}>
            <Skeleton width="10ch" />
          </p>
          <p className={runStyles.notice}>
            <Skeleton width="90%" />
          </p>
          <p className={runStyles.notice}>
            <Skeleton variant="block" width="112px" height="36px" />
          </p>
        </div>
      </div>
    </SkeletonRegion>
  );
}
