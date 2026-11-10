'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { DashboardCalendar } from '../dashboard/DashboardCalendar';
import { DashboardLadder, type LadderEntry } from '../dashboard/DashboardLadder';
import { DAY_MS, startOfDay } from '../dashboard/types';
import type { BaseAssignmentItem, StudentAssignmentItem } from './types';
import assignmentStyles from '../assignment/AssignmentPage.module.css';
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

export interface CourseScheduleProps {
  today: Date | null;
  loading: boolean;
  assignments: BaseAssignmentItem[];
  ladder: LadderEntry[];
}

/** The shared Calendar and On the ladder panels. */
export function CourseSchedule({ today, loading, assignments, ladder }: CourseScheduleProps) {
  return (
    <>
      {today ? (
        <DashboardCalendar
          today={today}
          deadlines={assignments.flatMap((assignment) => (assignment.dueDate ? [assignment.dueDate] : []))}
          legend="Assignment due"
        />
      ) : (
        <div className={panelStyles.railPlaceholder} />
      )}
      <DashboardLadder today={today} loading={loading} entries={ladder} />
    </>
  );
}

export interface StaffCoursePanelsProps {
  enrolledCount: number;
  taCount: number;
  needsGradingCount: number;
  rosterHref: string;
  rosterLabel: string;
  graderHref: string;
}

export function StaffCoursePanels({
  enrolledCount,
  taCount,
  needsGradingCount,
  rosterHref,
  rosterLabel,
  graderHref,
}: StaffCoursePanelsProps) {
  return (
    <>
      <section className={assignmentStyles.panel} aria-label="Roster">
        <div className={assignmentStyles.panelHead}>
          <h2 className={assignmentStyles.panelTitle}>Roster</h2>
        </div>
        <p className={styles.rosterRow}>
          Enrolled students <span className={styles.rosterValue}>{enrolledCount}</span>
        </p>
        <p className={styles.rosterRow}>
          TAs assigned <span className={styles.rosterValue}>{taCount}</span>
        </p>
        <Link href={rosterHref} className={assignmentStyles.panelLink}>
          {rosterLabel} →
        </Link>
      </section>

      <section className={assignmentStyles.panel} aria-label="Grading">
        <div className={assignmentStyles.panelHead}>
          <h2 className={assignmentStyles.panelTitle}>Grading</h2>
        </div>
        <Link href={graderHref} className={assignmentStyles.primaryLink} aria-label="View steps needing grading">
          Open grader
          {needsGradingCount > 0 && <span className={assignmentStyles.primaryCount}>{needsGradingCount}</span>}
        </Link>
        <p className={assignmentStyles.panelNote}>
          {needsGradingCount === 0
            ? 'Nothing needs grading right now.'
            : `${needsGradingCount} ${needsGradingCount === 1 ? 'submission needs' : 'submissions need'} grading.`}
        </p>
      </section>
    </>
  );
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

export function StudentCourseProgressPanel({ assignments }: { assignments: StudentAssignmentItem[] }) {
  const completed = assignments.filter((assignment) => assignment.progressPercent === 100).length;
  const percent = assignments.length > 0 ? Math.round((completed / assignments.length) * 100) : 0;
  const next = assignments.find((assignment) => assignment.progressPercent < 100 && !assignment.isUpcoming);

  return (
    <section className={assignmentStyles.panel} aria-label="Your progress">
      <div className={assignmentStyles.panelHead}>
        <h2 className={assignmentStyles.panelTitle}>Your progress</h2>
      </div>
      <p className={assignmentStyles.bigStat}>
        <span className={assignmentStyles.bigNumber}>
          {completed} of {assignments.length}
        </span>
        <span className={assignmentStyles.bigLabel}>assignments complete</span>
      </p>
      <div
        className={assignmentStyles.progressBar}
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <span className={assignmentStyles.progressDone} style={{ width: `${percent}%` }} />
      </div>
      <p className={assignmentStyles.panelNote}>
        {percent}% complete · {plural(assignments.length - completed, 'assignment')} remaining
      </p>
      {next && (
        <>
          <div className={assignmentStyles.divider} />
          <p className={assignmentStyles.continueLabel}>Next up</p>
          <p className={assignmentStyles.continueTitle}>{next.title}</p>
        </>
      )}
    </section>
  );
}

export function StatIcon({ children }: { children: ReactNode }) {
  return (
    <svg className={panelStyles.statIcon} width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      {children}
    </svg>
  );
}
