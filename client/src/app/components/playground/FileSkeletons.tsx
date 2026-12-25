import { Skeleton, SkeletonRegion, skeletonOrder, skeletonRows } from '@/app/components/skeleton';
import styles from './playground.module.css';

/** The search box and names in a file tree. */
export function FileListSkeleton() {
  return (
    <SkeletonRegion label="Loading...">
      <Skeleton variant="block" width="100%" height="36px" />
      {skeletonRows(6).map((row) => (
        <p key={row} className={styles.fileSkeletonRow} style={skeletonOrder(row)}>
          <Skeleton variant="block" width="14px" />
          <Skeleton width={`${12 + (row % 3) * 4}ch`} />
        </p>
      ))}
    </SkeletonRegion>
  );
}

const CODE_WIDTHS = ['46%', '62%', '38%', '74%', '55%', '30%', '66%', '48%'];

/** The contents of a file. */
export function FileSkeleton({ label }: { label: string }) {
  return (
    <SkeletonRegion label={label}>
      {CODE_WIDTHS.map((width, row) => (
        <p key={row} className={styles.fileSkeletonRow} style={skeletonOrder(row)}>
          <Skeleton width={width} />
        </p>
      ))}
    </SkeletonRegion>
  );
}
