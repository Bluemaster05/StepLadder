import { Skeleton, SkeletonRegion, skeletonOrder, skeletonRows } from '@/app/components/skeleton';
import panelStyles from '../dashboard/DashboardPanels.module.css';
import styles from './analytics.module.css';
import chartStyles from './charts/charts.module.css';

const COLUMN_HEIGHTS = ['24%', '38%', '30%', '56%', '72%', '92%', '80%', '60%', '44%', '28%'];

/** The columns of a chart that is still loading. */
export function ChartSkeleton({ height = 220 }: { height?: number }) {
  return (
    <div className={styles.skeletonColumns} style={{ height }}>
      {COLUMN_HEIGHTS.map((height, index) => (
        <span key={index} style={{ height, ...skeletonOrder(index) }}>
          <Skeleton variant="block" width="100%" height="100%" />
        </span>
      ))}
    </div>
  );
}

export interface AnalyticsSkeletonProps {
  tiles: number;
  /** The page has tabs under the numbers */
  hasTabs?: boolean;
}

/** The numbers across the top of an analytics page, and its first charts. */
export function AnalyticsSkeleton({ tiles, hasTabs = false }: AnalyticsSkeletonProps) {
  return (
    <SkeletonRegion label="Loading analytics…">
      <div className={`${panelStyles.stats} ${styles.stats}`}>
        {skeletonRows(tiles).map((tile) => (
          <div key={tile} className={panelStyles.statCard} style={skeletonOrder(tile)}>
            <div className={panelStyles.statTop}>
              <Skeleton width="13ch" />
            </div>
            <p className={panelStyles.statValue}>
              <Skeleton width="4ch" />
            </p>
            <p className={panelStyles.statSub}>
              <Skeleton width="12ch" />
            </p>
          </div>
        ))}
      </div>
      {hasTabs && (
        <div className={styles.tabs}>
          {skeletonRows(4).map((tab) => (
            <span key={tab} className={styles.tab}>
              <Skeleton width="5ch" />
            </span>
          ))}
        </div>
      )}
      {hasTabs && (
        <div>
          <p className={styles.sectionTitle}>
            <Skeleton width="8ch" />
          </p>
          <div className={styles.findings}>
            {skeletonRows(3).map((finding) => (
              <div key={finding} className={styles.finding} style={skeletonOrder(finding)}>
                <Skeleton variant="circle" width="8px" className={styles.findingMarkLoading} />
                <span style={{ flex: 1 }}>
                  <span className={styles.findingTitle}>
                    <Skeleton width="70%" />
                  </span>
                  <span className={styles.findingDetail}>
                    <Skeleton width="86%" />
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className={styles.charts}>
        {[true, false, false].map((isWide, index) => (
          <div key={index} className={`${chartStyles.card} ${isWide ? chartStyles.cardWide : ''}`}>
            <div className={chartStyles.head}>
              <span className={chartStyles.title}>
                <Skeleton width="18ch" />
              </span>
            </div>
            <ChartSkeleton height={isWide ? 300 : undefined} />
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}
