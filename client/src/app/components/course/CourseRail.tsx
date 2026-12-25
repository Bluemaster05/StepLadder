'use client';

import { CalendarSkeleton } from '../dashboard/DashboardSkeletons';
import { LoadingText, Skeleton } from '@/app/components/skeleton';
import { AppLink } from '@/app/components/app-link';
import { DashboardCalendar } from '../dashboard/DashboardCalendar';
import { DashboardLadder, type LadderEntry } from '../dashboard/DashboardLadder';
import { DAY_MS, formatTime, shortDate, startOfDay } from '../dashboard/types';
import type { BaseAssignmentItem, StudentAssignmentItem } from './types';
import panelStyles from '../dashboard/DashboardPanels.module.css';
import styles from './CoursePage.module.css';

const LADDER_LIMIT = 4;

/** Assignments due in the next seven days, for "On the ladder". */
export function toLadderEntries(
  assignments: BaseAssignmentItem[],
  today: Date | null,
  detail: (assignment: BaseAssignmentItem, due: Date, isToday: boolean) => string,
  href: (assignment: BaseAssignmentItem) => string
): LadderEntry[] {
  if (!today) return [];
  const todayStart = startOfDay(today);
  return assignments
    .flatMap((assignment) => {
      if (!assignment.dueDate) return [];
      const due = new Date(assignment.dueDate);
      const day = startOfDay(due);
      if (day < todayStart || day >= todayStart + 7 * DAY_MS) return [];
      return [
        {
          id: assignment.id,
          title: assignment.title,
          detail: detail(assignment, due, day === todayStart),
          dueDate: assignment.dueDate,
          href: href(assignment),
        },
      ];
    })
    .slice(0, LADDER_LIMIT);
}

export function formatDueCell(
  dueDate: string | null,
  todayStart: number | null
): { dateLabel: string; timeLabel: string; isToday: boolean } | null {
  if (!dueDate) return null;
  const due = new Date(dueDate);
  if (Number.isNaN(due.getTime())) return null;
  const isToday = todayStart !== null && startOfDay(due) === todayStart;
  return {
    dateLabel: isToday
      ? 'Today'
      : shortDate(due),
    timeLabel: formatTime(due),
    isToday,
  };
}

export function CourseChevronIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polyline points="9 18 15 12 9 6" />
    </svg>
  );
}

export interface CourseScheduleProps {
  today: Date | null;
  loading: boolean;
  assignments: BaseAssignmentItem[];
  assignmentHref: (assignmentId: number) => string;
  ladder: LadderEntry[];
}

/** The shared Calendar and On the ladder panels. */
export function CourseSchedule({ today, loading, assignments, assignmentHref, ladder }: CourseScheduleProps) {
  return (
    <>
      {today ? (
        <DashboardCalendar
          today={today}
          deadlines={assignments.flatMap(({ id, title, dueDate }) =>
            dueDate ? [{ id, title, dueDate, href: assignmentHref(id) }] : []
          )}
          legend="Assignment due"
        />
      ) : (
        <CalendarSkeleton />
      )}
      <DashboardLadder today={today} loading={loading} entries={ladder} />
    </>
  );
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

export interface StudentCourseProgressPanelProps {
  loading: boolean;
  assignments: StudentAssignmentItem[];
  /** The assignment the page suggests working on, if any */
  next: StudentAssignmentItem | null;
  assignmentHref: (assignmentId: number) => string;
}

export function StudentCourseProgressPanel({
  loading,
  assignments,
  next,
  assignmentHref,
}: StudentCourseProgressPanelProps) {
  const completed = assignments.filter((assignment) => assignment.progressPercent === 100).length;
  const remaining = assignments.length - completed;
  const percent = assignments.length > 0 ? Math.round((completed / assignments.length) * 100) : 0;

  return (
    <section className={panelStyles.railCard} aria-label="Course progress">
      <h2 className={panelStyles.railTitle}>Course progress</h2>
      <p className={styles.progressStat}>
        <span className={styles.progressFigure}>
          <LoadingText loading={loading}>
            {completed}
            <span className={styles.progressTotal}>/{assignments.length}</span>
          </LoadingText>
        </span>
        <span className={styles.progressLabel}>complete</span>
      </p>
      <div
        className={styles.progressBar}
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <span className={styles.progressFill} style={{ width: `${percent}%` }} />
      </div>
      <p className={styles.progressMeta}>
        <LoadingText loading={loading} width="28ch">
          {percent}% · {plural(remaining, 'assignment')} remaining
        </LoadingText>
      </p>
      {loading && (
        <>
          <div className={styles.progressDivider} />
          <p className={styles.nextLinkLabel}>
            <Skeleton width="8ch" />
          </p>
          <p className={styles.nextLinkTitle}>
            <Skeleton width="16ch" />
          </p>
        </>
      )}
      {next && (
        <>
          <div className={styles.progressDivider} />
          <AppLink href={assignmentHref(next.id)} className={styles.nextLink}>
            <span>
              <span className={styles.nextLinkLabel}>Up next</span>
              <span className={styles.nextLinkTitle}>{next.title}</span>
            </span>
            <span className={styles.rowChevron}>
              <CourseChevronIcon />
            </span>
          </AppLink>
        </>
      )}
    </section>
  );
}
