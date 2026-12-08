'use client';

import Link from 'next/link';
import { ArrowUpRightIcon } from '../header/icons';
import { startOfDay } from '../dashboard/types';
import { CourseSchedule, formatDueCell, toLadderEntries } from './CourseRail';
import type { CourseHeaderLabels, TeacherAssignmentItem, TeacherCourseStats } from './types';
import panelStyles from '../dashboard/DashboardPanels.module.css';
import styles from './CoursePage.module.css';

export interface TeacherCourseViewProps {
  courseId: number;
  course: CourseHeaderLabels;
  stats: TeacherCourseStats;
  assignments: TeacherAssignmentItem[];
  loading?: boolean;
  today: Date | null;
  /** The course is archived: hidden from course lists for everyone in it */
  archived: boolean;
  onOpenCreate: () => void;
  /** Opens the window for editing the course's details and archiving it */
  onOpenEdit: () => void;
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

export function TeacherCourseView({
  courseId,
  course,
  stats,
  assignments,
  loading = false,
  today,
  archived,
  onOpenCreate,
  onOpenEdit,
}: TeacherCourseViewProps) {
  const published = assignments.filter((assignment) => assignment.visableToStudents);
  const draftCount = assignments.length - published.length;
  const todayStart = today ? startOfDay(today) : null;
  const href = (assignmentId: number) => `/teacher/courses/${courseId}/assignments/${assignmentId}`;
  const rosterHref = `/teacher/courses/${courseId}/students`;
  const graderHref = `/courses/${courseId}/grader`;
  const eyebrow = [course.sequence, course.term].filter(Boolean).join(' · ');

  const ladder = toLadderEntries(
    published,
    today,
    () => `${course.title} · Submissions close`,
    (assignment) => href(assignment.id)
  );

  const hasGradingQueue = stats.needsGradingCount > 0;

  return (
    <div className={panelStyles.page}>
      <div className={panelStyles.mainColumn}>
        <header className={panelStyles.pageHeader}>
          <div className={panelStyles.pageHeaderText}>
            {eyebrow && <p className={panelStyles.welcomeDate}>{eyebrow}</p>}
            <h1 className={panelStyles.welcomeTitle}>{course.title}</h1>
            <p className={panelStyles.welcomeNote}>
              {plural(stats.enrolledStudentsCount, 'student')} · {plural(assignments.length, 'assignment')}
            </p>
          </div>
          <div className={panelStyles.headerActions}>
            {!loading && (
              <>
                {archived && <span className={styles.archivedBadge}>Archived</span>}
                <Link
                  href={graderHref}
                  className={hasGradingQueue ? panelStyles.primaryButton : panelStyles.secondaryButton}
                  aria-label="View steps needing grading"
                >
                  Open grader
                  <ArrowUpRightIcon size={14} />
                </Link>
                <button
                  type="button"
                  className={hasGradingQueue ? panelStyles.secondaryButton : panelStyles.primaryButton}
                  onClick={onOpenCreate}
                  title="Add a new assignment"
                >
                  Create assignment
                </button>
                <button
                  type="button"
                  className={panelStyles.secondaryButton}
                  onClick={onOpenEdit}
                  aria-label="Edit course"
                  title="Edit course"
                >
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
                    <path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
                    <path d="m15 5 4 4" />
                  </svg>
                  Edit course
                </button>
              </>
            )}
          </div>
        </header>

        {archived && (
          <p className={styles.archivedNotice} role="status">
            This course is archived. It is hidden from course lists for you, your TAs and your students, and
            its assignments and submissions are kept. To bring it back, open Edit course and unarchive it.
          </p>
        )}

        <section className={panelStyles.stats} aria-label="Summary">
          <Link
            href={rosterHref}
            className={panelStyles.statCard}
            aria-label="View and manage enrolled students"
          >
            <div className={panelStyles.statTop}>
              <span>Enrolled students</span>
              <span className={panelStyles.statCardArrow}>
                <ArrowUpRightIcon size={14} />
              </span>
            </div>
            <p className={panelStyles.statValue}>{stats.enrolledStudentsCount}</p>
            <p className={panelStyles.statSub}>Manage roster</p>
          </Link>

          <Link href={rosterHref} className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>TAs assigned</span>
              <span className={panelStyles.statCardArrow}>
                <ArrowUpRightIcon size={14} />
              </span>
            </div>
            <p className={panelStyles.statValue}>{stats.taCount}</p>
            <p className={panelStyles.statSub}>{stats.taCount === 0 ? 'None assigned' : 'Teaching support'}</p>
          </Link>

          <Link href={graderHref} className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>Requires grading</span>
              <span className={panelStyles.statCardArrow}>
                <ArrowUpRightIcon size={14} />
              </span>
            </div>
            <p className={`${panelStyles.statValue} ${panelStyles.statValueAccent}`}>
              {stats.needsGradingCount}
            </p>
            <p className={panelStyles.statSub}>
              {stats.needsGradingCount === 0 ? 'All caught up' : 'Waiting for review'}
            </p>
          </Link>

          <div className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>Published</span>
            </div>
            <p className={panelStyles.statValue}>{published.length}</p>
            <p className={panelStyles.statSub}>
              {draftCount === 0 ? 'All published' : `${plural(draftCount, 'draft')}`}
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

          {!loading && assignments.length === 0 ? (
            <div className={panelStyles.emptyCard}>
              <p>No assignments yet</p>
              <button
                type="button"
                className={`${panelStyles.secondaryButton} ${styles.emptyAction}`}
                onClick={onOpenCreate}
              >
                Create first assignment
              </button>
            </div>
          ) : (
            <div className={panelStyles.table}>
              <div className={`${panelStyles.row} ${styles.teacherRow} ${panelStyles.rowHead}`}>
                <span>Assignment</span>
                <span className={panelStyles.statusColumn}>Status</span>
                <span className={panelStyles.dueCell}>Due</span>
              </div>
              {assignments.map((assignment, index) => {
                const due = formatDueCell(assignment.dueDate, todayStart);
                return (
                  <Link
                    key={assignment.id}
                    href={href(assignment.id)}
                    className={`${panelStyles.row} ${styles.teacherRow}`}
                  >
                    <span className={`${styles.assignmentMain} ${styles.studentMain}`}>
                      <span className={styles.assignmentIndex}>{index + 1}</span>
                      <span className={styles.assignmentTitle}>{assignment.title}</span>
                    </span>

                    <span className={panelStyles.statusColumn}>
                      {assignment.visableToStudents ? (
                        <span className={panelStyles.statusInline}>
                          <i className={`${panelStyles.statusDot} ${panelStyles.statusDotOk}`} aria-hidden="true" />
                          Published
                        </span>
                      ) : (
                        <span className={`${panelStyles.statusInline} ${panelStyles.statusInlineMuted}`}>
                          <i className={panelStyles.statusDot} aria-hidden="true" />
                          Draft
                        </span>
                      )}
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
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <aside className={panelStyles.rail}>
        <CourseSchedule today={today} loading={loading} assignments={published} ladder={ladder} />
      </aside>
    </div>
  );
}
