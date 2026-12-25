import {
  Skeleton,
  SkeletonRegion,
  skeletonLineWidth,
  skeletonOrder,
  skeletonRows,
} from '@/app/components/skeleton';
import styles from './grading-runs.module.css';

export interface PanelSkeletonProps {
  /** Lines of "name: value" */
  facts?: number;
  /** Height of a box under them, e.g. for a log */
  boxHeight?: string;
}

/** A titled panel of facts. */
export function PanelSkeleton({ facts = 0, boxHeight }: PanelSkeletonProps) {
  return (
    <div className={styles.panel}>
      <p className={styles.sectionTitle}>
        <Skeleton width="12ch" />
      </p>
      {facts > 0 && (
        <dl className={styles.facts}>
          {skeletonRows(facts).map((row) => (
            <div key={row} style={{ display: 'contents', ...skeletonOrder(row) }}>
              <dt>
                <Skeleton width="12ch" />
              </dt>
              <dd>
                <Skeleton width={skeletonLineWidth(row)} />
              </dd>
            </div>
          ))}
        </dl>
      )}
      {boxHeight && <Skeleton variant="block" width="100%" height={boxHeight} />}
    </div>
  );
}

export interface DetailPageSkeletonProps {
  label: string;
  main: PanelSkeletonProps[];
  rail: PanelSkeletonProps[];
  /** Has a line under the title */
  hasSubtitle?: boolean;
  /** Has a button on the right, e.g. "Run now" */
  hasAction?: boolean;
}

/** One run, submission, request or job: its title, a line about it, and its panels. */
export function DetailPageSkeleton({
  label,
  main,
  rail,
  hasSubtitle = true,
  hasAction = true,
}: DetailPageSkeletonProps) {
  return (
    <SkeletonRegion label={label}>
      <div className={styles.titleWrapper}>
        <div className={styles.title}>
          <Skeleton width="min(12ch, 100%)" />
        </div>
        {hasSubtitle && (
          <p className={styles.subtitle}>
            <Skeleton width="min(48ch, 90%)" />
          </p>
        )}
      </div>
      <div className={styles.detailHeader}>
        <Skeleton variant="pill" width="88px" height="26px" />
        <Skeleton width="30ch" />
        {hasAction && (
          <div className={styles.detailActions}>
            <Skeleton variant="block" width="122px" height="36px" />
          </div>
        )}
      </div>
      <div className={styles.detailLayout}>
        <div className={styles.detailMain}>
          {main.map((panel, index) => (
            <PanelSkeleton key={index} {...panel} />
          ))}
        </div>
        <div className={styles.detailRail}>
          {rail.map((panel, index) => (
            <PanelSkeleton key={index} {...panel} />
          ))}
        </div>
      </div>
    </SkeletonRegion>
  );
}

/** The row of numbers at the top of a page. */
export function CounterSkeletons({ count }: { count: number }) {
  return (
    <div className={styles.counters}>
      {skeletonRows(count).map((counter) => (
        <div key={counter} className={styles.counter} style={skeletonOrder(counter)}>
          <span className={styles.counterValue}>
            <Skeleton width="4ch" />
          </span>
          <span className={styles.counterLabel}>
            <Skeleton width="13ch" />
          </span>
        </div>
      ))}
    </div>
  );
}
