'use client';

import { AssignmentRowSkeletons } from './CourseSkeletons';
import { AppLink } from '@/app/components/app-link';
import { Pager, usePagedList } from '../pager';
import { startOfDay } from '../dashboard/types';
import { formatDueCell } from './CourseRail';
import type { StudentAssignmentItem } from './types';
import panelStyles from '../dashboard/DashboardPanels.module.css';
import styles from './CoursePage.module.css';

const ASSIGNMENTS_PAGE_SIZE = 25;

/** Whether the day it was due is over. Work due today or with no due date isn't past. */
export function isPastDue(assignment: StudentAssignmentItem, todayStart: number | null): boolean {
  return (
    todayStart !== null &&
    assignment.dueDate !== null &&
    startOfDay(new Date(assignment.dueDate)) < todayStart
  );
}

export interface StudentAssignmentTableProps {
  assignments: StudentAssignmentItem[];
  /** Each assignment's place in the whole course, by id */
  numbers: Map<number, number>;
  todayStart: number | null;
  assignmentHref: (assignmentId: number) => string;
  /** For screen readers, e.g. "Past assignment pages" */
  pagerLabel: string;
  loading?: boolean;
}

export function StudentAssignmentTable({
  assignments,
  numbers,
  todayStart,
  assignmentHref,
  pagerLabel,
  loading = false,
}: StudentAssignmentTableProps) {
  const { pageItems, pager, listRef } = usePagedList(assignments, { pageSize: ASSIGNMENTS_PAGE_SIZE });

  return (
    <>
      <div className={panelStyles.table} ref={listRef}>
        <div
          className={`${panelStyles.row} ${styles.studentRow} ${panelStyles.rowHead} ${styles.studentHead}`}
        >
          <span>Assignment</span>
          <span>Progress</span>
          <span>Status</span>
          <span className={panelStyles.dueCell}>Due</span>
        </div>
        {loading && <AssignmentRowSkeletons role="student" />}
        {pageItems.map((assignment) => {
          const due = formatDueCell(assignment.dueDate, todayStart);
          const isComplete = assignment.progressPercent === 100;
          const isActive = assignment.isStarted && !isComplete;
          return (
            <AppLink
              key={assignment.id}
              href={assignmentHref(assignment.id)}
              className={`${panelStyles.row} ${styles.studentRow}`}
            >
              <span className={`${styles.assignmentMain} ${styles.studentMain}`}>
                <span className={styles.assignmentIndex}>{numbers.get(assignment.id)}</span>
                <span className={styles.assignmentTitle}>{assignment.title}</span>
              </span>

              <span className={`${panelStyles.subProgress} ${styles.studentProgressCol}`}>
                <span className={panelStyles.rowSub}>{assignment.progressPercent}%</span>
                <span
                  className={panelStyles.miniTrack}
                  role="progressbar"
                  aria-valuenow={assignment.progressPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <span
                    className={panelStyles.miniFill}
                    style={{ width: `${assignment.progressPercent}%` }}
                  />
                </span>
              </span>

              <span className={styles.studentStatusCol}>
                {isComplete ? (
                  <span className={panelStyles.statusInline}>
                    <i className={`${panelStyles.statusDot} ${panelStyles.statusDotOk}`} aria-hidden="true" />
                    Complete
                  </span>
                ) : assignment.isClosed ? (
                  <span className={panelStyles.badge}>Closed</span>
                ) : isPastDue(assignment, todayStart) ? (
                  <span className={panelStyles.overdueBadge}>Overdue</span>
                ) : isActive ? (
                  <span className={panelStyles.statusInline}>
                    <i className={`${panelStyles.statusDot} ${panelStyles.statusDotActive}`} aria-hidden="true" />
                    {assignment.statusLabel}
                  </span>
                ) : (
                  <span className={`${panelStyles.statusInline} ${panelStyles.statusInlineMuted}`}>
                    <i className={panelStyles.statusDot} aria-hidden="true" />
                    {assignment.statusLabel}
                  </span>
                )}
              </span>

              <span className={`${panelStyles.dueCell} ${styles.studentDueCol}`}>
                {due ? (
                  <>
                    <span className={due.isToday ? panelStyles.dueToday : panelStyles.dueDate}>
                      {due.dateLabel}
                    </span>
                    <span className={panelStyles.rowSub}>{due.timeLabel}</span>
                  </>
                ) : (
                  <span className={panelStyles.rowSub}>No due date</span>
                )}
              </span>
            </AppLink>
          );
        })}
      </div>
      <Pager {...pager} label={pagerLabel} />
    </>
  );
}
