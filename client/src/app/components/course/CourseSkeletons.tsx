import {
  Skeleton,
  SkeletonRegion,
  skeletonLineWidth,
  skeletonOrder,
  skeletonRows,
} from '@/app/components/skeleton';
import panelStyles from '../dashboard/DashboardPanels.module.css';
import styles from './CoursePage.module.css';

export interface AssignmentRowSkeletonsProps {
  /** Whose table: each role has its own columns */
  role: 'student' | 'teacher' | 'ta';
}

const ROW_CLASS = { student: styles.studentRow, teacher: styles.teacherRow, ta: styles.taRow };

/** Rows of a course's assignment table, under its headings. */
export function AssignmentRowSkeletons({ role }: AssignmentRowSkeletonsProps) {
  const isStudent = role === 'student';
  return (
    <SkeletonRegion label="Loading assignments…">
      {skeletonRows(5).map((row) => (
        <div key={row} className={`${panelStyles.row} ${ROW_CLASS[role]}`} style={skeletonOrder(row)}>
          <span className={`${styles.assignmentMain} ${isStudent ? styles.studentMain : ''}`}>
            <Skeleton variant="block" width="28px" />
            <span className={styles.assignmentTitle} style={{ flex: 1 }}>
              <Skeleton width={skeletonLineWidth(row)} />
            </span>
          </span>

          {isStudent && (
            <span className={`${panelStyles.subProgress} ${styles.studentProgressCol}`}>
              <span className={panelStyles.rowSub}>
                <Skeleton width="4ch" />
              </span>
              <Skeleton variant="pill" width="112px" height="4px" />
            </span>
          )}

          {role !== 'ta' && (
            <span className={isStudent ? styles.studentStatusCol : panelStyles.statusColumn}>
              <span className={panelStyles.statusInline}>
                <Skeleton width="10ch" />
              </span>
            </span>
          )}

          <span className={`${panelStyles.dueCell} ${isStudent ? styles.studentDueCol : ''}`}>
            <span className={panelStyles.dueDate}>
              <Skeleton width="6ch" />
            </span>
            <span className={panelStyles.rowSub}>
              <Skeleton width="8ch" />
            </span>
          </span>

          {role === 'ta' && <span className={styles.rowChevron} />}
        </div>
      ))}
    </SkeletonRegion>
  );
}

/** Buttons in the page header, which depend on the course. */
export function HeaderButtonSkeletons({ widths }: { widths: string[] }) {
  return widths.map((width, index) => <Skeleton key={index} variant="block" width={width} height="36px" />);
}
