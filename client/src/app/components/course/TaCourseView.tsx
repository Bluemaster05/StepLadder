'use client';

import { AppLink } from '@/app/components/app-link';
import { ArrowUpRightIcon } from '../header/icons';
import { LinkedStatCard } from '../dashboard/LinkedStatCard';
import { shortDate, startOfDay } from '../dashboard/types';
import { TIPS } from '../tooltip';
import { CourseChevronIcon, CourseSchedule, formatDueCell, toLadderEntries } from './CourseRail';
import type { CourseHeaderLabels, TaAssignmentItem, TaCourseStats } from './types';
import assignmentStyles from '../assignment/AssignmentPage.module.css';
import panelStyles from '../dashboard/DashboardPanels.module.css';
import styles from './CoursePage.module.css';
import { LoadError } from '@/app/components/load-error';

export interface TaCourseViewProps {
  courseId: number;
  course: CourseHeaderLabels;
  stats: TaCourseStats;
  assignments: TaAssignmentItem[];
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

export function TaCourseView({
  courseId,
  course,
  stats,
  assignments,
  loading = false,
  loadError,
  onRetry,
  today,
  archived = false,
  emptyMessage = 'No assignments yet',
}: TaCourseViewProps) {
  const { needsGradingCount, enrolledStudentsCount, taCount } = stats;
  const todayStart = today ? startOfDay(today) : null;
  const href = (assignmentId: number) => `/ta/courses/${courseId}/assignments/${assignmentId}`;
  const rosterHref = `/ta/courses/${courseId}/students`;
  const graderHref = `/courses/${courseId}/grader`;
  const drafts = assignments.filter((assignment) => assignment.visableToStudents === false).length;
  const eyebrow = [course.sequence, course.term].filter(Boolean).join(' · ');

  const ladder = toLadderEntries(
    assignments,
    today,
    () => `${course.title} · Submissions close`,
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
                ? 'Loading course…'
                : [
                    enrolledStudentsCount !== null && plural(enrolledStudentsCount, 'student'),
                    !loadError && plural(assignments.length, 'assignment'),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
            </p>
          </div>
          <div className={panelStyles.headerActions}>
            {!loading && archived && <span className={assignmentStyles.heroBadge}>Archived</span>}
            <AppLink href={rosterHref} className={panelStyles.secondaryButton}>
              View roster
            </AppLink>
            <AppLink
              href={graderHref}
              className={archived ? panelStyles.secondaryButton : panelStyles.primaryButton}
            >
              Open grader
              <ArrowUpRightIcon size={14} />
            </AppLink>
          </div>
        </header>

        {archived && (
          <p className={styles.archivedNotice} role="status">
            This course is archived and read-only.
          </p>
        )}

        <section className={panelStyles.stats} aria-label="Summary">
          <AppLink href={rosterHref} className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>Enrolled students</span>
              <span className={panelStyles.statCardArrow}>
                <ArrowUpRightIcon size={14} />
              </span>
            </div>
            <p className={panelStyles.statValue}>{loading ? '…' : (enrolledStudentsCount ?? '—')}</p>
            <p className={panelStyles.statSub}>Roster &amp; grades</p>
          </AppLink>

          <div className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>TAs assigned</span>
            </div>
            <p className={panelStyles.statValue}>{loading ? '…' : (taCount ?? '—')}</p>
          </div>

          <LinkedStatCard
            href={graderHref}
            label="Requires grading"
            info={TIPS.needsGrading}
            value={loading ? '…' : (needsGradingCount ?? '—')}
            sub={!loading && needsGradingCount === 0 && 'All caught up'}
          />

          <div className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>Published</span>
            </div>
            <p className={panelStyles.statValue}>{loading ? '…' : loadError ? '—' : assignments.length - drafts}</p>
            <p className={panelStyles.statSub}>
              {!loadError && (drafts > 0 ? plural(drafts, 'draft') : 'All published')}
            </p>
          </div>
        </section>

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
              <div className={`${panelStyles.row} ${styles.taRow} ${panelStyles.rowHead}`}>
                <span>Assignment</span>
                <span className={panelStyles.dueCell}>Due</span>
                <span />
              </div>
              {assignments.map((assignment, index) => {
                const due = formatDueCell(assignment.dueDate, todayStart);
                return (
                  <AppLink
                    key={assignment.id}
                    href={href(assignment.id)}
                    className={`${panelStyles.row} ${styles.taRow}`}
                  >
                    <span className={styles.assignmentMain}>
                      <span className={styles.assignmentIndex}>{index + 1}</span>
                      <span className={styles.assignmentTitle}>{assignment.title}</span>
                      {assignment.visableToStudents === false && (
                        <span className={panelStyles.badge}>Draft</span>
                      )}
                      {assignment.visableToStudents !== false && assignment.opensAt && (
                        <span className={panelStyles.badge}>Opens {shortDate(new Date(assignment.opensAt))}</span>
                      )}
                      {assignment.isClosed && <span className={panelStyles.badge}>Closed</span>}
                    </span>

                    <span className={panelStyles.dueCell}>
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

                    <span className={styles.rowChevron}>
                      <CourseChevronIcon />
                    </span>
                  </AppLink>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <aside className={panelStyles.rail}>
        <CourseSchedule today={today} loading={loading} assignments={assignments} assignmentHref={href} ladder={ladder} />
      </aside>
    </div>
  );
}
