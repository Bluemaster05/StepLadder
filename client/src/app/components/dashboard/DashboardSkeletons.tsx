import {
  Skeleton,
  skeletonHeldClass,
  SkeletonRegion,
  skeletonLineWidth,
  skeletonOrder,
  skeletonRows,
} from '@/app/components/skeleton';
import adminStyles from './AdminDashboard.module.css';
import styles from './DashboardPanels.module.css';

export function CourseCardSkeletons() {
  return (
    <SkeletonRegion label="Loading courses…">
      <div className={styles.courses}>
        {skeletonRows(3).map((row) => (
          <div key={row} className={styles.courseCard} style={skeletonOrder(row)}>
            <span className={styles.courseTop}>
              <Skeleton variant="block" width="16px" />
              <span className={styles.courseLabel}>
                <Skeleton width="10ch" />
              </span>
            </span>
            <span className={styles.courseTitle}>
              <Skeleton width={skeletonLineWidth(row + 2)} />
            </span>
            <span className={styles.courseTerm}>
              <Skeleton width="72%" />
            </span>
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}

/** The student dashboard's "Up next" card. */
export function NextStepSkeleton() {
  return (
    <div className={`${styles.nextStepCard} ${skeletonHeldClass}`} aria-hidden="true">
      <div className={styles.nextStepCopy}>
        <div className={styles.nextStepMeta}>
          <Skeleton width="22ch" />
          <span className={styles.badge}>
            <Skeleton width="8ch" />
          </span>
        </div>
        <p className={styles.nextStepTitle}>
          <Skeleton width="min(18ch, 80%)" />
        </p>
        <p className={styles.nextStepDue}>
          <Skeleton width="24ch" />
        </p>
      </div>
      <Skeleton variant="block" width="164px" height="36px" />
    </div>
  );
}

function TitleAndSub({ row }: { row: number }) {
  return (
    <span className={styles.rowMain}>
      <span className={styles.rowTitle}>
        <Skeleton width={skeletonLineWidth(row)} />
      </span>
      <span className={styles.rowSub}>
        <Skeleton width={skeletonLineWidth(row + 3)} />
      </span>
    </span>
  );
}

function DueCell() {
  return (
    <span className={styles.dueCell}>
      <span className={styles.dueDate}>
        <Skeleton width="6ch" />
      </span>
      <span className={styles.rowSub}>
        <Skeleton width="8ch" />
      </span>
    </span>
  );
}

/** Rows of the "Upcoming assignments" table, under its headings. */
export function UpcomingRowSkeletons({ hasProgress = false }: { hasProgress?: boolean }) {
  return (
    <SkeletonRegion label="Loading assignments…">
      {skeletonRows(4).map((row) => (
        <div key={row} className={styles.row} style={skeletonOrder(row)}>
          <TitleAndSub row={row} />
          <span className={styles.statusColumn}>
            {hasProgress ? (
              <span className={styles.subProgress}>
                <span className={styles.dueDate}>
                  <Skeleton width="13ch" />
                </span>
                <Skeleton variant="pill" width="112px" height="4px" />
              </span>
            ) : (
              <span className={styles.statusInline}>
                <Skeleton width="12ch" />
              </span>
            )}
          </span>
          <DueCell />
        </div>
      ))}
    </SkeletonRegion>
  );
}

export function GradingRunsTableSkeleton() {
  return (
    <SkeletonRegion label="Loading grading runs…">
      <div className={styles.table}>
        <div className={styles.runsSummary}>
          <Skeleton variant="pill" width="100%" height="6px" />
          <div className={styles.runsLegend}>
            <Skeleton width="34ch" />
          </div>
        </div>
        {skeletonRows(3).map((row) => (
          <div key={row} className={`${styles.row} ${styles.runsRow}`} style={skeletonOrder(row)}>
            <TitleAndSub row={row} />
            <span className={styles.statusColumn}>
              <span className={styles.statusInline}>
                <Skeleton width="11ch" />
              </span>
            </span>
            <span className={styles.subProgress}>
              <span className={styles.dueDate}>
                <Skeleton width="12ch" />
              </span>
              <span className={styles.rowSub}>
                <Skeleton width="16ch" />
              </span>
            </span>
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}

/** The calendar before the browser's date is known. */
export function CalendarSkeleton() {
  return (
    <section className={styles.railCard} aria-label="Calendar" aria-busy="true">
      <div className={styles.cardHead}>
        <h2 className={styles.railTitle}>Calendar</h2>
        <Skeleton variant="block" width="54px" height="28px" />
      </div>
      <div className={styles.cardHead}>
        <p className={styles.monthLabel}>
          <Skeleton width="14ch" />
        </p>
        <div className={styles.monthNav}>
          <Skeleton variant="block" width="28px" />
          <Skeleton variant="block" width="28px" />
        </div>
      </div>
      <div className={styles.calendarGrid}>
        {skeletonRows(7).map((day) => (
          <span key={day} className={styles.weekday}>
            <Skeleton width="1ch" />
          </span>
        ))}
        {skeletonRows(35).map((day) => (
          <span key={day} className={styles.day} style={skeletonOrder(Math.floor(day / 7))}>
            <Skeleton variant="block" width="20px" />
          </span>
        ))}
      </div>
      <p className={styles.legend}>
        <Skeleton width="16ch" />
      </p>
    </section>
  );
}

export function LadderSkeleton() {
  return (
    <SkeletonRegion label="Loading…">
      <div className={styles.ladderList}>
        {skeletonRows(2).map((row) => (
          <div key={row} className={styles.ladderItem} style={skeletonOrder(row)}>
            <span className={styles.ladderDate}>
              <small>
                <Skeleton width="3ch" />
              </small>
              <Skeleton width="2ch" />
            </span>
            <span className={styles.rowMain}>
              <span className={styles.ladderTitle}>
                <Skeleton width={skeletonLineWidth(row + 2)} />
              </span>
              <span className={styles.rowSub}>
                <Skeleton width="86%" />
              </span>
              <span className={styles.rowSub}>
                <Skeleton width="8ch" />
              </span>
            </span>
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}

export interface RailRowSkeletonsProps {
  label: string;
  count: number;
  /** Lines under the name */
  subLines?: number;
  hasPill?: boolean;
}

/** Rows of a rail card with a name and a line under it, e.g. jobs or grader configs. */
export function RailRowSkeletons({ label, count, subLines = 1, hasPill }: RailRowSkeletonsProps) {
  return (
    <SkeletonRegion label={label}>
      {skeletonRows(count).map((row) => (
        <div key={row} className={styles.configRow} style={skeletonOrder(row)}>
          <span className={styles.rowMain} style={{ flex: 1 }}>
            <span className={styles.ladderTitle}>
              <Skeleton width={skeletonLineWidth(row + 2)} />
            </span>
            {skeletonRows(subLines).map((line) => (
              <span key={line} className={styles.rowSub}>
                <Skeleton width={line === 0 ? '88%' : skeletonLineWidth(row)} />
              </span>
            ))}
            </span>
            {hasPill && <Skeleton variant="pill" width="84px" height="24px" />}
        </div>
      ))}
    </SkeletonRegion>
  );
}

/** The admin dashboard's "Grading pipeline" card. */
export function PipelineSkeleton() {
  return (
    <SkeletonRegion label="Loading grading runs…">
      <div className={adminStyles.card}>
        <Skeleton variant="pill" width="100%" height="10px" />
        <div className={adminStyles.legend}>
          <Skeleton width="40ch" />
        </div>
        <dl className={adminStyles.facts}>
          {skeletonRows(3).map((fact) => (
            <div key={fact} style={skeletonOrder(fact)}>
              <dt>
                <Skeleton width="14ch" />
              </dt>
              <dd>
                <Skeleton width="6ch" />
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </SkeletonRegion>
  );
}

/** A dashboard table of titles with a value on the right. */
export function DashboardTableSkeleton({
  label,
  rowClassName,
  leadingPill = false,
}: {
  label: string;
  rowClassName: string;
  /** The first column is a tag, e.g. a log's level */
  leadingPill?: boolean;
}) {
  return (
    <SkeletonRegion label={label}>
      <div className={styles.table}>
        {skeletonRows(4).map((row) => (
          <div key={row} className={`${styles.row} ${rowClassName}`} style={skeletonOrder(row)}>
            {leadingPill && <Skeleton variant="pill" width="68px" height="24px" />}
            <TitleAndSub row={row} />
            <span className={leadingPill ? styles.dueCell : undefined}>
              <Skeleton width="8ch" />
            </span>
            {!leadingPill && <Skeleton width="80%" />}
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}
