'use client';

import { AppLink } from '@/app/components/app-link';
import { ArrowUpRightIcon } from '../header/icons';
import { startOfDay } from '../dashboard/types';
import {
  CourseSchedule,
  StudentCourseProgressPanel,
  formatDueCell,
  toLadderEntries,
} from './CourseRail';
import { StudentAssignmentTable, isPastDue } from './StudentAssignmentTable';
import type { CourseHeaderLabels, StudentAssignmentItem } from './types';
import assignmentStyles from '../assignment/AssignmentPage.module.css';
import panelStyles from '../dashboard/DashboardPanels.module.css';
import styles from './CoursePage.module.css';
import { LoadError } from '@/app/components/load-error';

export interface StudentCourseViewProps {
  courseId: number;
  course: CourseHeaderLabels;
  /** Earliest due first */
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
    assignment.progressPercent < 100 && isPastDue(assignment, todayStart);

  // Assignments come in earliest due first; past work shows the most recent first
  const current = assignments.filter((assignment) => !isPastDue(assignment, todayStart));
  const past = assignments.filter((assignment) => isPastDue(assignment, todayStart)).reverse();
  const numbers = new Map(assignments.map((assignment, index) => [assignment.id, index + 1]));
  const currentHeading = past.length > 0 ? 'Current assignments' : 'Assignments';

  // The same pick as the dashboard: work that is still on time comes before overdue work
  const workable = remaining.filter((assignment) => !assignment.isClosed);
  const open = workable.filter((assignment) => !assignment.isUpcoming);
  const nextAssignment =
    open.find((assignment) => !isOverdue(assignment)) ?? open[0] ?? workable[0] ?? null;
  const nextDue = nextAssignment ? formatDueCell(nextAssignment.dueDate, todayStart) : null;

  const eyebrow = [course.sequence, course.term].filter(Boolean).join(' · ');

  const ladder = toLadderEntries(
    workable,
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
            <AppLink href={href(nextAssignment.id)} className={panelStyles.primaryButton}>
              {nextAssignment.isStarted ? 'Continue assignment' : 'Open assignment'}
              <ArrowUpRightIcon size={14} />
            </AppLink>
          </section>
        )}

        <section aria-label={currentHeading}>
          <div className={panelStyles.sectionHead}>
            <h2 className={panelStyles.sectionTitle}>{currentHeading}</h2>
            {current.length > 0 && (
              <span className={panelStyles.sectionCount}>{current.length} total</span>
            )}
          </div>

          {loadError ? (
            <LoadError message={loadError} onRetry={onRetry} />
          ) : !loading && current.length === 0 ? (
            <p className={panelStyles.emptyCard}>
              {past.length > 0 ? 'No current assignments' : emptyMessage}
            </p>
          ) : (
            <StudentAssignmentTable
              assignments={current}
              numbers={numbers}
              todayStart={todayStart}
              assignmentHref={href}
              pagerLabel="Current assignment pages"
            />
          )}
        </section>

        {!loadError && past.length > 0 && (
          <section aria-label="Past assignments">
            <div className={panelStyles.sectionHead}>
              <h2 className={panelStyles.sectionTitle}>Past assignments</h2>
              <span className={panelStyles.sectionCount}>{past.length} total</span>
            </div>
            <StudentAssignmentTable
              assignments={past}
              numbers={numbers}
              todayStart={todayStart}
              assignmentHref={href}
              pagerLabel="Past assignment pages"
            />
          </section>
        )}
      </div>

      <aside className={panelStyles.rail}>
        <StudentCourseProgressPanel
          assignments={assignments}
          next={archived ? null : nextAssignment}
          assignmentHref={href}
        />
        <CourseSchedule today={today} loading={loading} assignments={workable} assignmentHref={href} ladder={ladder} />
      </aside>
    </div>
  );
}
