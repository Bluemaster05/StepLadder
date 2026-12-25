'use client';

import Link from 'next/link';
import { ArrowUpRightIcon } from '../header/icons';
import { startOfDay } from '../dashboard/types';
import {
  CourseSchedule,
  StudentCourseProgressPanel,
  formatDueCell,
  toLadderEntries,
} from './CourseRail';
import type { CourseHeaderLabels, StudentAssignmentItem } from './types';
import assignmentStyles from '../assignment/AssignmentPage.module.css';
import panelStyles from '../dashboard/DashboardPanels.module.css';
import styles from './CoursePage.module.css';
import { LoadError } from '@/app/components/load-error';

export interface StudentCourseViewProps {
  courseId: number;
  course: CourseHeaderLabels;
  assignments: StudentAssignmentItem[];
  loading?: boolean;
  /** Why the assignments couldn't be loaded */
  loadError: string | null;
  onRetry: () => void;
  today: Date | null;
  archived?: boolean;
  emptyMessage?: string;
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

export function StudentCourseView({
  courseId,
  course,
  assignments,
  loading = false,
  loadError,
  onRetry,
  today,
  archived = false,
  emptyMessage = 'No assignments yet',
}: StudentCourseViewProps) {
  const href = (assignmentId: number) => `/student/courses/${courseId}/assignments/${assignmentId}`;
  const todayStart = today ? startOfDay(today) : null;
  const remaining = assignments.filter((assignment) => assignment.progressPercent < 100);
  const completedCount = assignments.length - remaining.length;

  const isOverdue = (assignment: StudentAssignmentItem) =>
    todayStart !== null &&
    assignment.dueDate !== null &&
    assignment.progressPercent < 100 &&
    startOfDay(new Date(assignment.dueDate)) < todayStart;

  // The same pick as the dashboard: work that is still on time comes before overdue work
  const open = remaining.filter((assignment) => !assignment.isUpcoming);
  const nextAssignment =
    open.find((assignment) => !isOverdue(assignment)) ?? open[0] ?? remaining[0] ?? null;
  const nextDue = nextAssignment ? formatDueCell(nextAssignment.dueDate, todayStart) : null;

  const eyebrow = [course.sequence, course.term].filter(Boolean).join(' · ');

  const ladder = toLadderEntries(
    remaining,
    today,
    (_assignment, due, isToday) =>
      `${course.title} · ${isToday ? 'Today' : due.toLocaleDateString('en-US', { weekday: 'long' })}`,
    (assignment) => href(assignment.id)
  );

  return (
    <div className={panelStyles.page}>
      <div className={panelStyles.mainColumn}>
        <header className={panelStyles.pageHeader}>
          <div className={panelStyles.pageHeaderText}>
            {eyebrow && <p className={panelStyles.welcomeDate}>{eyebrow}</p>}
            <h1 className={panelStyles.welcomeTitle}>{course.title}</h1>
            <p className={panelStyles.welcomeNote}>
              {loading
                ? 'Loading assignments…'
                : loadError
                  ? null
                  : assignments.length === 0
                  ? 'No assignments posted yet'
                  : `${completedCount} of ${plural(assignments.length, 'assignment')} complete`}
            </p>
          </div>
          {!loading && archived && (
            <div className={panelStyles.headerActions}>
              <span className={assignmentStyles.heroBadge}>Archived</span>
            </div>
          )}
        </header>

        {archived && (
          <p className={styles.archivedNotice} role="status">
            This course is archived and read-only. Submissions are closed.
          </p>
        )}

        {!archived && nextAssignment && (
          <section className={panelStyles.nextStepCard} aria-label="Up next">
            <div className={panelStyles.nextStepCopy}>
              <div className={panelStyles.nextStepMeta}>
                <span>Up next</span>
                <span>·</span>
                <span>{nextAssignment.progressPercent}% complete</span>
                {isOverdue(nextAssignment) && (
                  <span className={panelStyles.overdueBadge}>Overdue</span>
                )}
              </div>
              <h2 className={panelStyles.nextStepTitle}>{nextAssignment.title}</h2>
              <p className={panelStyles.nextStepDue}>
                {nextDue
                  ? `Due ${nextDue.isToday ? 'today' : nextDue.dateLabel} at ${nextDue.timeLabel}`
                  : 'No due date'}
              </p>
            </div>
            <Link href={href(nextAssignment.id)} className={panelStyles.primaryButton}>
              {nextAssignment.isStarted ? 'Continue assignment' : 'Open assignment'}
              <ArrowUpRightIcon size={14} />
            </Link>
          </section>
        )}

        <section aria-label="Assignments">
          <div className={panelStyles.sectionHead}>
            <h2 className={panelStyles.sectionTitle}>Assignments</h2>
            {assignments.length > 0 && (
              <span className={panelStyles.sectionCount}>{assignments.length} total</span>
            )}
          </div>

          {loadError ? (
            <LoadError message={loadError} onRetry={onRetry} />
          ) : !loading && assignments.length === 0 ? (
            <p className={panelStyles.emptyCard}>{emptyMessage}</p>
          ) : (
            <div className={panelStyles.table}>
              <div
                className={`${panelStyles.row} ${styles.studentRow} ${panelStyles.rowHead} ${styles.studentHead}`}
              >
                <span>Assignment</span>
                <span>Progress</span>
                <span>Status</span>
                <span className={panelStyles.dueCell}>Due</span>
              </div>
              {assignments.map((assignment, index) => {
                const due = formatDueCell(assignment.dueDate, todayStart);
                const isComplete = assignment.progressPercent === 100;
                const isActive = assignment.isStarted && !isComplete;
                return (
                  <Link
                    key={assignment.id}
                    href={href(assignment.id)}
                    className={`${panelStyles.row} ${styles.studentRow}`}
                  >
                    <span className={`${styles.assignmentMain} ${styles.studentMain}`}>
                      <span className={styles.assignmentIndex}>{index + 1}</span>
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
                      ) : isOverdue(assignment) ? (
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
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <aside className={panelStyles.rail}>
        <StudentCourseProgressPanel
          assignments={assignments}
          next={archived ? null : nextAssignment}
          assignmentHref={href}
        />
        <CourseSchedule today={today} loading={loading} assignments={remaining} assignmentHref={href} ladder={ladder} />
      </aside>
    </div>
  );
}
