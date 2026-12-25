import {
  Skeleton,
  SkeletonRegion,
  skeletonLineWidth,
  skeletonOrder,
  skeletonRows,
} from '@/app/components/skeleton';
import styles from './AssignmentPage.module.css';

export interface StepCardSkeletonsProps {
  label: string;
  count?: number;
  /** What is left of the title */
  marker?: 'number' | 'avatar' | 'none';
  /** The first card is open, as it is once an assignment's steps load */
  isFirstOpen?: boolean;
  /** Adds a progress bar under the title */
  hasProgress?: boolean;
}

/** Cards of a list, e.g. an assignment's steps or a class's students. */
export function StepCardSkeletons({
  label,
  count = 4,
  marker = 'number',
  isFirstOpen = false,
  hasProgress = false,
}: StepCardSkeletonsProps) {
  return (
    <SkeletonRegion label={label}>
      {skeletonRows(count).map((row) => (
        <div key={row} className={styles.stepCard} style={skeletonOrder(row)}>
          <div className={styles.stepHeader}>
            {marker === 'number' && <Skeleton variant="block" width="28px" />}
            {marker === 'avatar' && <Skeleton variant="circle" width="36px" />}
            <div className={styles.stepHeading}>
              <p className={styles.stepTitle}>
                <Skeleton width={skeletonLineWidth(row)} />
              </p>
              <p className={styles.stepMeta}>
                <Skeleton width={skeletonLineWidth(row + 3)} />
              </p>
              {hasProgress && (
                <div style={{ marginTop: 8 }}>
                  <Skeleton variant="pill" width="260px" height="4px" />
                </div>
              )}
            </div>
            <div className={styles.stepRight}>
              <Skeleton variant="block" width="76px" height="22px" />
              <Skeleton variant="block" width="18px" />
            </div>
          </div>
          {isFirstOpen && row === 0 && (
            <div className={styles.stepBody}>
              <div className={styles.instructions}>
                {['92%', '84%', '61%'].map((width) => (
                  <p key={width}>
                    <Skeleton width={width} />
                  </p>
                ))}
              </div>
              <Skeleton variant="block" width="100%" height="120px" />
            </div>
          )}
        </div>
      ))}
    </SkeletonRegion>
  );
}

/** Files and links in the resources card. */
export function ResourceSkeletons() {
  return (
    <SkeletonRegion label="Loading…">
      <div className={styles.resourceList}>
        {skeletonRows(2).map((row) => (
          <div key={row} className={styles.resourceRow} style={skeletonOrder(row)}>
            <Skeleton variant="block" width="40px" />
            <div className={styles.resourceText}>
              <span className={styles.resourceName}>
                <Skeleton width={skeletonLineWidth(row + 2)} />
              </span>
              <span className={styles.resourceMeta}>
                <Skeleton width="12ch" />
              </span>
            </div>
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}

/** The "On your courses" kind of rail list: a title, a line and a link for each. */
export function RailListSkeleton({ label, rowClassName }: { label: string; rowClassName: string }) {
  return (
    <SkeletonRegion label={label}>
      {skeletonRows(4).map((row) => (
        <div key={row} className={rowClassName} style={skeletonOrder(row)}>
          <p className={styles.detailValue}>
            <Skeleton width={skeletonLineWidth(row + 2)} />
          </p>
          <p className={styles.detailSub}>
            <Skeleton width="80%" />
          </p>
          <p className={styles.panelNote}>
            <Skeleton width="13ch" />
          </p>
        </div>
      ))}
    </SkeletonRegion>
  );
}
