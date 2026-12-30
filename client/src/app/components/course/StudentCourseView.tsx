'use client';

import { NextStepSkeleton } from '../dashboard/DashboardSkeletons';
import { LoadingText, Skeleton, useRevealClass } from '@/app/components/skeleton';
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
import type { CourseHeaderLabels, CourseMuteState, StudentAssignmentItem } from './types';
import assignmentStyles from '../assignment/AssignmentPage.module.css';
import panelStyles from '../dashboard/DashboardPanels.module.css';
import { CourseMutePanel } from './CourseMutePanel';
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
  mute: CourseMuteState;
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
  mute,
  archived = false,
  emptyMessage = 'No assignments yet',
}: StudentCourseViewProps) {
  const reveal = useRevealClass(loading);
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
  const open = workable.filter((assignment) => assignment.opensAt === null);
  const nextAssignment =
    open.find((assignment) => !isOverdue(assignment)) ?? open[0] ?? null;
  const nextDue = nextAssignment ? formatDueCell(nextAssignment.dueDate, todayStart) : null;

  const eyebrow = [course.sequence, course.term].filter(Boolean).join(' · ');
  const isTitleLoading = loading && !course.title;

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
            {(eyebrow || isTitleLoading) && (
              <p className={panelStyles.welcomeDate}>{eyebrow || <Skeleton width="24ch" />}</p>
            )}
            <h1 className={panelStyles.welcomeTitle}>
              <LoadingText loading={isTitleLoading} width="min(12ch, 100%)">
                {course.title}
              </LoadingText>
            </h1>
            <p className={panelStyles.welcomeNote}>
              <LoadingText loading={loading} width="26ch">
                {loadError
                  ? null
                  : assignments.length === 0
                    ? 'No assignments posted yet'
                    : `${completedCount} of ${plural(assignments.length, 'assignment')} complete`}
              </LoadingText>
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

        {loading && !archived && <NextStepSkeleton />}
        {!archived && nextAssignment && (
          <section className={`${panelStyles.nextStepCard} ${reveal}`} aria-label="Up next">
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
            {(loading || current.length > 0) && (
              <span className={panelStyles.sectionCount}>
                <LoadingText loading={loading} width="7ch">
                  {current.length} total
                </LoadingText>
              </span>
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
              loading={loading}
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
          loading={loading}
          assignments={assignments}
          next={archived ? null : nextAssignment}
          assignmentHref={href}
        />
        <CourseSchedule today={today} loading={loading} assignments={workable} assignmentHref={href} ladder={ladder} />
        {!archived && <CourseMutePanel mute={mute} audience="student" />}
      </aside>
    </div>
  );
}
