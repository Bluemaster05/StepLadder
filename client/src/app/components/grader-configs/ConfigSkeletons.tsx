import {
  Skeleton,
  skeletonHeldClass,
  SkeletonRegion,
  skeletonLineWidth,
  skeletonOrder,
  skeletonRows,
} from '@/app/components/skeleton';
import styles from './grader-configs.module.css';

export interface ConfigCardSkeletonsProps {
  label: string;
  count?: number;
  /** Lines under the name */
  metaLines?: number;
  /** Widths of the buttons on the right */
  buttons?: string[];
}

/** Cards of a list with a name, details and buttons: configs, labs or access tokens. */
export function ConfigCardSkeletons({
  label,
  count = 3,
  metaLines = 1,
  buttons = ['68px'],
}: ConfigCardSkeletonsProps) {
  return (
    <SkeletonRegion label={label}>
      <div className={styles.configList}>
        {skeletonRows(count).map((row) => (
          <div key={row} className={styles.configCard} style={skeletonOrder(row)}>
            <div className={styles.configText}>
              <span className={styles.configName}>
                <Skeleton width={skeletonLineWidth(row + 1)} />
              </span>
              {skeletonRows(metaLines).map((line) => (
                <span key={line} className={styles.configMeta}>
                  <Skeleton width={line === 0 ? '78%' : '30%'} />
                </span>
              ))}
            </div>
            <div className={styles.configActions}>
              {buttons.map((width, index) => (
                <Skeleton key={index} variant="block" width={width} height="36px" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}

const FIELD_COLUMNS = {
  1: 'minmax(0, 1fr)',
  2: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))',
};

export interface FieldPanelSkeletonProps {
  fields?: number;
  /** Left out, there are as many as fit */
  columns?: 1 | 2;
}

/** A panel of labeled inputs. */
export function FieldPanelSkeleton({ fields = 4, columns }: FieldPanelSkeletonProps) {
  return (
    <div className={`${styles.panel} ${styles.section} ${skeletonHeldClass}`}>
      <p className={styles.sectionTitle}>
        <Skeleton width="14ch" />
      </p>
      <div className={styles.fieldGrid} style={columns && { gridTemplateColumns: FIELD_COLUMNS[columns] }}>
        {skeletonRows(fields).map((row) => (
          <div key={row} className={styles.field} style={skeletonOrder(row)}>
            <span className={styles.label}>
              <Skeleton width="11ch" />
            </span>
            <Skeleton variant="block" width="100%" height="38px" />
          </div>
        ))}
      </div>
    </div>
  );
}

function FactsPanelSkeleton({ rows }: { rows: number }) {
  return (
    <div className={styles.panel}>
      <p className={styles.sectionTitle}>
        <Skeleton width="14ch" />
      </p>
      <dl className={styles.details}>
        {skeletonRows(rows).map((row) => (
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
    </div>
  );
}

export interface ConfigPageSkeletonProps {
  label: string;
  /** "facts" to read, or "fields" to fill in */
  kind: 'facts' | 'fields';
  /** The rows in each panel of the main column */
  panels: number[];
  /** Has a line under the title */
  hasSubtitle?: boolean;
  /** Widths of the buttons under the title */
  buttons?: string[];
  /** Has the workspace layout on the right */
  hasRail?: boolean;
}

/** One config, build or lab: its title and panels. */
export function ConfigPageSkeleton({
  label,
  kind,
  panels,
  hasSubtitle = false,
  buttons = [],
  hasRail = true,
}: ConfigPageSkeletonProps) {
  return (
    <SkeletonRegion label={label}>
      <div className={styles.titleWrapper}>
        <div className={styles.title}>
          <Skeleton width="min(18ch, 100%)" />
        </div>
        {hasSubtitle && (
          <p className={styles.subtitle}>
            <Skeleton width="min(52ch, 90%)" />
          </p>
        )}
        {buttons.length > 0 && (
          <div className={styles.titleActions}>
            {buttons.map((width, index) => (
              <Skeleton key={index} variant="block" width={width} height="36px" />
            ))}
          </div>
        )}
      </div>
      <div className={hasRail ? styles.formLayout : undefined}>
        <div>
          {panels.map((rows, index) =>
            kind === 'facts' ? (
              <FactsPanelSkeleton key={index} rows={rows} />
            ) : (
              <FieldPanelSkeleton key={index} fields={rows} columns={1} />
            )
          )}
        </div>
        {hasRail && (
          <div className={styles.panel}>
            <p className={styles.sectionTitle}>
              <Skeleton width="16ch" />
            </p>
            <Skeleton variant="block" width="100%" height="280px" />
          </div>
        )}
      </div>
    </SkeletonRegion>
  );
}
