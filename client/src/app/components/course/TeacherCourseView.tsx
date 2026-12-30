'use client';

import { AssignmentRowSkeletons, HeaderButtonSkeletons } from './CourseSkeletons';
import { LoadingText, Skeleton } from '@/app/components/skeleton';
import { AppLink } from '@/app/components/app-link';
import EditIcon from '@mui/icons-material/Edit';
import { ArrowUpRightIcon } from '../header/icons';
import { LinkedStatCard } from '../dashboard/LinkedStatCard';
import { shortDate, startOfDay } from '../dashboard/types';
import { TIPS } from '../tooltip';
import { CourseSchedule, formatDueCell, toLadderEntries } from './CourseRail';
import type { CourseHeaderLabels, CourseMuteState, TeacherAssignmentItem, TeacherCourseStats } from './types';
import assignmentStyles from '../assignment/AssignmentPage.module.css';
import panelStyles from '../dashboard/DashboardPanels.module.css';
import { CourseMutePanel } from './CourseMutePanel';
import styles from './CoursePage.module.css';
import { LoadError } from '@/app/components/load-error';

export interface TeacherCourseViewProps {
  courseId: number;
  course: CourseHeaderLabels;
  stats: TeacherCourseStats;
  assignments: TeacherAssignmentItem[];
  loading?: boolean;
  /** Why the assignments couldn't be loaded */
  loadError: string | null;
  onRetry: () => void;
  today: Date | null;
  mute: CourseMuteState;
  /** The course is archived: read-only and hidden from course lists for everyone in it */
  archived: boolean;
  unarchiving?: boolean;
  onUnarchive?: () => void;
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
  loadError,
  onRetry,
  today,
  mute,
  archived,
  unarchiving = false,
  onUnarchive,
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
  // Loading again, e.g. after adding an assignment, keeps what is on screen
  const isFirstLoad = loading && assignments.length === 0 && stats.enrolledStudentsCount === null;
  const isTitleLoading = isFirstLoad && !course.title;

  const ladder = toLadderEntries(
    published,
    today,
    () => `${course.title} · Submissions close`,
    (assignment) => href(assignment.id)
  );

  const hasGradingQueue = stats.needsGradingCount !== null && stats.needsGradingCount > 0;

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
              <LoadingText loading={isFirstLoad} width="26ch">
                {[
                  stats.enrolledStudentsCount !== null && plural(stats.enrolledStudentsCount, 'student'),
                  !loadError && plural(assignments.length, 'assignment'),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </LoadingText>
            </p>
          </div>
          <div className={panelStyles.headerActions}>
            {isFirstLoad && <HeaderButtonSkeletons widths={['126px', '88px', '147px', '124px']} />}
            {!isFirstLoad && (
              <>
                {archived && <span className={assignmentStyles.heroBadge}>Archived</span>}
                <AppLink
                  href={graderHref}
                  className={!archived && hasGradingQueue ? panelStyles.primaryButton : panelStyles.secondaryButton}
                  aria-label="View steps needing grading"
                >
                  Open grader
                  <ArrowUpRightIcon size={14} />
                </AppLink>
                <AppLink href={`/teacher/courses/${courseId}/analytics`} className={panelStyles.secondaryButton}>
                  Analytics
                </AppLink>
                {archived ? (
                  onUnarchive && (
                    <button
                      type="button"
                      className={panelStyles.primaryButton}
                      onClick={onUnarchive}
                      disabled={unarchiving}
                    >
                      {unarchiving ? 'Unarchiving…' : 'Unarchive course'}
                    </button>
                  )
                ) : (
                  <>
                    <button
                      type="button"
                      className={hasGradingQueue ? panelStyles.secondaryButton : panelStyles.primaryButton}
                      onClick={onOpenCreate}
                    >
                      Create assignment
                    </button>
                    <button
                      type="button"
                      className={panelStyles.secondaryButton}
                      onClick={onOpenEdit}
                    >
                      <EditIcon sx={{ fontSize: 18 }} />
                      Edit course
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        </header>

        {archived && (
          <p className={styles.archivedNotice} role="status">
            This course is archived and read-only. Unarchive it to make changes.
          </p>
        )}

        <section className={panelStyles.stats} aria-label="Summary">
          <AppLink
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
            <p className={panelStyles.statValue}>
              <LoadingText loading={isFirstLoad}>{stats.enrolledStudentsCount ?? '—'}</LoadingText>
            </p>
            <p className={panelStyles.statSub}>{archived ? 'View roster' : 'Manage roster'}</p>
          </AppLink>

          <AppLink href={rosterHref} className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>TAs assigned</span>
              <span className={panelStyles.statCardArrow}>
                <ArrowUpRightIcon size={14} />
              </span>
            </div>
            <p className={panelStyles.statValue}>
              <LoadingText loading={isFirstLoad}>{stats.taCount ?? '—'}</LoadingText>
            </p>
            {stats.taCount === 0 && <p className={panelStyles.statSub}>None assigned</p>}
          </AppLink>

          <LinkedStatCard
            href={graderHref}
            label="Requires grading"
            info={TIPS.needsGrading}
            value={<LoadingText loading={isFirstLoad}>{stats.needsGradingCount ?? '—'}</LoadingText>}
            sub={stats.needsGradingCount === 0 && 'All caught up'}
          />

          <div className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>Published</span>
            </div>
            <p className={panelStyles.statValue}>
              <LoadingText loading={isFirstLoad}>{loadError ? '—' : published.length}</LoadingText>
            </p>
            <p className={panelStyles.statSub}>
              <LoadingText loading={isFirstLoad} width="12ch">
                {!loadError && (draftCount === 0 ? 'All published' : plural(draftCount, 'draft'))}
              </LoadingText>
            </p>
          </div>
        </section>

        <section aria-label="Assignments">
          <div className={panelStyles.sectionHead}>
            <h2 className={panelStyles.sectionTitle}>Assignments</h2>
            {(isFirstLoad || assignments.length > 0) && (
              <span className={panelStyles.sectionCount}>
                <LoadingText loading={isFirstLoad} width="7ch">
                  {assignments.length} total
                </LoadingText>
              </span>
            )}
          </div>

          {loadError ? (
            <LoadError message={loadError} onRetry={onRetry} />
          ) : !loading && assignments.length === 0 ? (
            <div className={panelStyles.emptyCard}>
              <p>No assignments yet</p>
              {!archived && (
                <button
                  type="button"
                  className={`${panelStyles.secondaryButton} ${styles.emptyAction}`}
                  onClick={onOpenCreate}
                >
                  Create first assignment
                </button>
              )}
            </div>
          ) : (
            <div className={panelStyles.table}>
              <div className={`${panelStyles.row} ${styles.teacherRow} ${panelStyles.rowHead}`}>
                <span>Assignment</span>
                <span className={panelStyles.statusColumn}>Status</span>
                <span className={panelStyles.dueCell}>Due</span>
              </div>
              {isFirstLoad && <AssignmentRowSkeletons role="teacher" />}
              {assignments.map((assignment, index) => {
                const due = formatDueCell(assignment.dueDate, todayStart);
                return (
                  <AppLink
                    key={assignment.id}
                    href={href(assignment.id)}
                    className={`${panelStyles.row} ${styles.teacherRow}`}
                  >
                    <span className={styles.assignmentMain}>
                      <span className={styles.assignmentIndex}>{index + 1}</span>
                      <span className={styles.assignmentTitle}>{assignment.title}</span>
                    </span>

                    <span className={`${panelStyles.statusColumn} ${panelStyles.statusStack}`}>
                      {assignment.visableToStudents && assignment.opensAt ? (
                        <>
                          <span className={`${panelStyles.statusInline} ${panelStyles.statusInlineMuted}`}>
                            <i className={panelStyles.statusDot} aria-hidden="true" />
                            Scheduled
                          </span>
                          <span className={panelStyles.rowSub}>Opens {shortDate(new Date(assignment.opensAt))}</span>
                        </>
                      ) : assignment.visableToStudents && assignment.isClosed ? (
                        <span className={`${panelStyles.statusInline} ${panelStyles.statusInlineMuted}`}>
                          <i className={panelStyles.statusDot} aria-hidden="true" />
                          Closed
                        </span>
                      ) : assignment.visableToStudents ? (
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
                  </AppLink>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <aside className={panelStyles.rail}>
        <CourseSchedule today={today} loading={isFirstLoad} assignments={published} assignmentHref={href} ladder={ladder} />
        {!archived && <CourseMutePanel mute={mute} audience="staff" />}
      </aside>
    </div>
  );
}
