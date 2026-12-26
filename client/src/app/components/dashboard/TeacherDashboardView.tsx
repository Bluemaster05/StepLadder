"use client";

import { CalendarSkeleton, CourseCardSkeletons, GradingRunsTableSkeleton, RailRowSkeletons, UpcomingRowSkeletons } from "./DashboardSkeletons";
import { LoadingText, Skeleton, useRevealClass } from "@/app/components/skeleton";
import type { ReactNode } from "react";
import { AppLink } from "@/app/components/app-link";
import { ArrowUpRightIcon } from "../header/icons";
import { courseIconFor } from "./courseIcons";
import { DashboardCalendar } from "./DashboardCalendar";
import { DashboardLadder, type LadderEntry } from "./DashboardLadder";
import {
  DAY_MS,
  TEACHER_UPCOMING_LIMIT,
  formatTime,
  startOfDay,
  type CalendarDeadline,
  type GradeConfigSummary,
  type GradingRunGroup,
  type TeacherAssignment,
  type TeacherCourse,
  type TeacherDashboardStats,
} from "./types";
import { ShowMore } from "@/app/components/pager";
import { InfoTip, TIPS } from "@/app/components/tooltip";
import { LinkedStatCard } from "./LinkedStatCard";
import { useShownCourses } from "./useShownCourses";
import styles from "./DashboardPanels.module.css";
import { LoadError } from "@/app/components/load-error";

const LADDER_LIMIT = 4;
const ASSIGNMENTS_HREF = "/teacher/assignments";
const GRADE_CONFIGS_HREF = "/teacher/grader-configs";
const GRADING_RUNS_HREF = "/teacher/grading-runs";
const STUDENTS_HREF = "/teacher/students";

const RUN_STATUS_LABEL: Record<GradingRunGroup["status"], string> = {
  running: "Running",
  completed: "Completed",
  "needs-retry": "Needs retry",
};

const RUN_STATUS_DOT: Record<GradingRunGroup["status"], string> = {
  running: styles.statusDotRunning,
  completed: styles.statusDotOk,
  "needs-retry": styles.statusDotError,
};

export interface TeacherDashboardViewProps {
  userName: string;
  /** Null until the browser's date is known */
  today: Date | null;
  loading: boolean;
  /** Why what the page is about couldn't be loaded */
  loadError: string | null;
  onRetry: () => void;
  courses: TeacherCourse[];
  upcoming: TeacherAssignment[];
  deadlines: CalendarDeadline[];
  gradingRuns: GradingRunGroup[];
  configs: GradeConfigSummary[];
  configCount: number | null;
  stats: TeacherDashboardStats;
  /** Set for teachers who are also platform admins */
  platformHref?: string | null;
  /** The course-wide grader to open from the Requires grading card */
  graderHref?: string | null;
  onAddCourse: () => void;
  createCourseModal: ReactNode;
}

function assignmentHref(assignment: TeacherAssignment): string {
  return `/teacher/courses/${assignment.courseId}/assignments/${assignment.id}`;
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function reviewSentence(count: number | null): string | null {
  if (count === null) return null;
  if (count === 0) return "All submissions reviewed";
  return `${plural(count, "submission")} waiting for review`;
}

function ChevronRightIcon() {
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

export function TeacherDashboardView({
  userName: _userName,
  today,
  loading,
  loadError,
  onRetry,
  courses,
  upcoming,
  deadlines,
  gradingRuns,
  configs,
  configCount,
  stats,
  platformHref,
  graderHref,
  onAddCourse,
  createCourseModal,
}: TeacherDashboardViewProps) {
  const reveal = useRevealClass(loading);
  const { shownCourses, toggle } = useShownCourses(courses);
  void _userName;
  const todayStart = today ? startOfDay(today) : null;

  const ladder: LadderEntry[] =
    todayStart === null
      ? []
      : upcoming
          .flatMap((assignment) => {
            if (!assignment.dueDate) return [];
            if (startOfDay(new Date(assignment.dueDate)) >= todayStart + 7 * DAY_MS) return [];
            return [
              {
                id: assignment.id,
                title: assignment.title,
                detail: `${assignment.courseTitle} · Submissions close`,
                dueDate: assignment.dueDate,
                href: assignmentHref(assignment),
              },
            ];
          })
          .slice(0, LADDER_LIMIT);

  const welcomeNote = reviewSentence(stats.needsGrading);
  const totalRuns = stats.runs ?? 0;
  const completedRuns = Math.max(0, totalRuns - stats.running - stats.failed);
  const runSegments =
    totalRuns > 0
      ? [
          { key: "completed", label: "Completed", value: completedRuns, className: styles.runsSegDone, dotClass: styles.statusDotOk },
          { key: "running", label: "Running", value: stats.running, className: styles.runsSegRunning, dotClass: styles.statusDotRunning },
          { key: "failed", label: "Needs retry", value: stats.failed, className: styles.runsSegFailed, dotClass: styles.statusDotError },
        ]
      : [];

  if (loadError) {
    return (
      <div className={styles.page}>
        <div className={styles.mainColumn}>
          <h1 className={styles.welcomeTitle}>Teaching overview</h1>
          <LoadError message={loadError} onRetry={onRetry} />
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.mainColumn}>
        <header className={styles.pageHeader}>
          <div className={styles.pageHeaderText}>
            <p className={styles.welcomeDate}>
              {today?.toLocaleDateString("en-US", {
                weekday: "long",
                month: "long",
                day: "numeric",
                year: "numeric",
              })}
            </p>
            <h1 className={styles.welcomeTitle}>Teaching overview</h1>
            {(loading || welcomeNote) && (
              <p className={styles.welcomeNote}>
                <LoadingText loading={loading} width="30ch">
                  {welcomeNote}
                </LoadingText>
              </p>
            )}
          </div>
          <div className={styles.headerActions}>
            <button
              type="button"
              className={graderHref || loading ? styles.secondaryButton : styles.primaryButton}
              onClick={onAddCourse}
            >
              Create course
            </button>
            {loading && <Skeleton variant="block" width="126px" height="36px" />}
            {graderHref && (
              <AppLink href={graderHref} className={styles.primaryButton}>
                Open grader
                <ArrowUpRightIcon size={14} />
              </AppLink>
            )}
          </div>
        </header>

        <section className={styles.stats} aria-label="Summary">
          <AppLink href={STUDENTS_HREF} className={styles.statCard}>
            <div className={styles.statTop}>
              <span>Enrolled students</span>
              <span className={styles.statCardArrow}>
                <ArrowUpRightIcon size={14} />
              </span>
            </div>
            <p className={styles.statValue}>
              <LoadingText loading={loading}>{stats.students ?? "—"}</LoadingText>
            </p>
            <p className={styles.statSub}>
              <LoadingText loading={loading} width="15ch">
                {courses.length > 0 ? `Across ${plural(courses.length, "course")}` : "No courses yet"}
              </LoadingText>
            </p>
          </AppLink>

          <LinkedStatCard
            href={graderHref ?? ASSIGNMENTS_HREF}
            label="Requires grading"
            info={TIPS.needsGrading}
            value={<LoadingText loading={loading}>{stats.needsGrading ?? "—"}</LoadingText>}
            sub={
              <LoadingText loading={loading} width="20ch">
                {stats.needsGrading === 0 ? "All caught up" : "Waiting across courses"}
              </LoadingText>
            }
          />

          <div className={styles.statCard}>
            <div className={styles.statTop}>
              <span className={styles.statLabel}>
                Active assignments
                <InfoTip label="Active assignments">{TIPS.activeAssignments}</InfoTip>
              </span>
            </div>
            <p className={styles.statValue}>
              <LoadingText loading={loading}>{stats.activeAssignments}</LoadingText>
            </p>
            <p className={styles.statSub}>
              <LoadingText loading={loading} width="15ch">
                {plural(stats.deadlinesToday, "deadline")} today
              </LoadingText>
            </p>
          </div>

          <AppLink href={GRADING_RUNS_HREF} className={styles.statCard}>
            <div className={styles.statTop}>
              <span>Grading runs (7d)</span>
              <span className={styles.statCardArrow}>
                <ArrowUpRightIcon size={14} />
              </span>
            </div>
            <p className={styles.statValue}>
              <LoadingText loading={loading}>{stats.runs ?? "—"}</LoadingText>
            </p>
            <p className={styles.statSub}>
              <LoadingText loading={loading} width="22ch">
                {stats.running} running · {stats.failed} {stats.failed === 1 ? "needs" : "need"} retry
              </LoadingText>
            </p>
          </AppLink>
        </section>

        <section aria-label="My courses">
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>My courses</h2>
            {loading && (
              <span className={styles.sectionCount}>
                <Skeleton width="10ch" />
              </span>
            )}
            {courses.length > 0 && <span className={styles.sectionCount}>{courses.length} teaching</span>}
          </div>
          {loading ? (
            <CourseCardSkeletons />
          ) : courses.length === 0 ? (
            <p className={styles.emptyCard}>No courses yet</p>
          ) : (
            <>
              <div className={`${styles.courses} ${reveal}`}>
                {shownCourses.map((course) => (
                  <AppLink key={course.id} href={`/teacher/courses/${course.id}`} className={styles.courseCard}>
                    <span className={styles.courseTop}>
                      <svg
                        className={styles.courseIcon}
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        {courseIconFor(course.id)}
                      </svg>
                      <span className={styles.courseLabel}>{course.label}</span>
                      <span className={styles.courseArrow}>
                        <ArrowUpRightIcon size={14} />
                      </span>
                    </span>
                    <span className={styles.courseTitle}>{course.title}</span>
                    <span className={styles.courseTerm}>
                      {course.studentCount === null ? "" : `${plural(course.studentCount, "student")} · `}
                      {plural(course.activeAssignments, "active assignment")}
                    </span>
                  </AppLink>
                ))}
              </div>
              {toggle && <ShowMore onClick={toggle.onClick}>{toggle.label}</ShowMore>}
            </>
          )}
        </section>

        <section aria-label="Upcoming assignments">
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>Upcoming assignments</h2>
            {upcoming.length > 0 && (
              <AppLink href={ASSIGNMENTS_HREF} className={styles.textLink}>
                View all {upcoming.length} →
              </AppLink>
            )}
          </div>
          {!loading && upcoming.length === 0 ? (
            <p className={styles.emptyCard}>No upcoming assignments</p>
          ) : (
            <div className={styles.table}>
              <div className={`${styles.row} ${styles.rowHead}`}>
                <span>Assignment</span>
                <span className={styles.statusColumn}>Completed</span>
                <span className={styles.dueCell}>Due</span>
              </div>
              {loading && <UpcomingRowSkeletons hasProgress />}
              {upcoming.slice(0, TEACHER_UPCOMING_LIMIT).map((assignment) => {
                const due = assignment.dueDate ? new Date(assignment.dueDate) : null;
                const dueToday = due !== null && startOfDay(due) === todayStart;
                const total = assignment.totalStudents ?? 0;
                const pct =
                  assignment.completed !== null && total > 0
                    ? Math.min(100, Math.round((assignment.completed / total) * 100))
                    : 0;
                return (
                  <AppLink key={assignment.id} href={assignmentHref(assignment)} className={styles.row}>
                    <span className={styles.rowMain}>
                      <span className={styles.rowTitle}>{assignment.title}</span>
                      <span className={styles.rowSub}>{assignment.courseTitle}</span>
                    </span>
                    <span className={styles.statusColumn}>
                      {assignment.completed !== null && (
                        <span className={styles.subProgress}>
                          <span className={styles.subProgressRow}>
                            <span className={styles.dueDate}>
                              {assignment.completed} / {total}
                            </span>
                            <span className={styles.rowSub}>completed</span>
                          </span>
                          {total > 0 && (
                            <span className={styles.miniTrack} aria-hidden="true">
                              <span className={styles.miniFill} style={{ width: `${pct}%` }} />
                            </span>
                          )}
                        </span>
                      )}
                    </span>
                    <span className={styles.dueCell}>
                      {due ? (
                        <>
                          <span className={dueToday ? styles.dueToday : styles.dueDate}>
                            {dueToday
                              ? "Today"
                              : due.toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                          </span>
                          <span className={styles.rowSub}>{formatTime(due)}</span>
                        </>
                      ) : (
                        <span className={styles.rowSub}>No due date</span>
                      )}
                    </span>
                  </AppLink>
                );
              })}
            </div>
          )}
        </section>

        <section aria-label="Grading runs">
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>Grading runs</h2>
            <AppLink href={GRADING_RUNS_HREF} className={styles.textLink}>
              View all runs →
            </AppLink>
          </div>
          {loading ? (
            <GradingRunsTableSkeleton />
          ) : gradingRuns.length === 0 && totalRuns === 0 ? (
            <p className={styles.emptyCard}>
              {stats.runs === null ? "Grading runs could not be loaded" : "No grading runs yet"}
            </p>
          ) : (
            <div className={`${styles.table} ${reveal}`}>
              {totalRuns > 0 && (
                <div className={styles.runsSummary}>
                  <div
                    className={styles.runsBar}
                    role="img"
                    aria-label={runSegments.map((seg) => `${seg.value} ${seg.label.toLowerCase()}`).join(", ")}
                  >
                    {runSegments
                      .filter((seg) => seg.value > 0)
                      .map((seg) => (
                        <span
                          key={seg.key}
                          className={`${styles.runsSeg} ${seg.className}`}
                          style={{ width: `${(seg.value / totalRuns) * 100}%` }}
                        />
                      ))}
                  </div>
                  <div className={styles.runsLegend}>
                    {runSegments.map((seg) => (
                      <span key={seg.key} className={styles.runsLegendItem}>
                        <i className={`${styles.statusDot} ${seg.dotClass}`} aria-hidden="true" />
                        {seg.label} <strong>{seg.value}</strong>
                      </span>
                    ))}
                    <span className={styles.runsLegendPeriod}>Last 7 days</span>
                  </div>
                </div>
              )}

              {gradingRuns.length > 0 && (
                <>
                  <div className={`${styles.row} ${styles.runsRow} ${styles.rowHead}`}>
                    <span>Assignment</span>
                    <span className={styles.statusColumn}>Status</span>
                    <span>Progress</span>
                  </div>
                  {gradingRuns.map((group) => {
                    const runPct = group.total > 0 ? Math.min(100, Math.round((group.graded / group.total) * 100)) : 0;
                    return (
                      <AppLink
                        key={group.assignmentId}
                        href={`/teacher/courses/${group.courseId}/assignments/${group.assignmentId}/grading-runs`}
                        className={`${styles.row} ${styles.runsRow}`}
                      >
                        <span className={styles.rowMain}>
                          <span className={styles.rowTitle}>{group.title}</span>
                          <span className={styles.rowSub}>{group.courseTitle}</span>
                        </span>
                        <span className={styles.statusColumn}>
                          <span className={styles.statusInline}>
                            <i className={`${styles.statusDot} ${RUN_STATUS_DOT[group.status]}`} aria-hidden="true" />
                            {RUN_STATUS_LABEL[group.status]}
                          </span>
                        </span>
                        <span className={styles.subProgress}>
                          <span className={styles.subProgressRow}>
                            <span className={styles.dueDate}>
                              {group.graded} / {group.total}
                            </span>
                            <span className={styles.rowSub}>graded</span>
                          </span>
                          {group.status === "running" && (
                            <span
                              className={styles.progressTrack}
                              role="progressbar"
                              aria-valuenow={runPct}
                              aria-valuemin={0}
                              aria-valuemax={100}
                            >
                              <span className={styles.progressFill} style={{ width: `${runPct}%` }} />
                            </span>
                          )}
                          <span className={styles.rowSub}>{group.detail}</span>
                        </span>
                      </AppLink>
                    );
                  })}
                </>
              )}
            </div>
          )}
        </section>
      </div>

      <div className={styles.rail}>
        {today ? (
          <DashboardCalendar today={today} deadlines={deadlines} legend="Assignment due" />
        ) : (
          <CalendarSkeleton />
        )}
        <DashboardLadder today={today} loading={loading} entries={ladder} />

        {platformHref && (
          <section className={styles.railCard} aria-label="Platform overview">
            <div className={styles.cardHead}>
              <h2 className={styles.railTitle}>Platform overview</h2>
            </div>
            <p className={styles.railMeta}>Users, grading workers, errors, and jobs</p>
            <AppLink href={platformHref} className={`${styles.textLink} ${styles.manageLink}`}>
              Open admin dashboard →
            </AppLink>
          </section>
        )}

        <section className={styles.railCard} aria-label="Grader configs">
          <div className={styles.cardHead}>
            <h2 className={styles.railTitle}>Grader configs</h2>
          </div>
          {(loading || configCount !== null) && (
            <p className={styles.railMeta}>
              <LoadingText loading={loading} width="9ch">
                {plural(configCount ?? 0, "config")}
              </LoadingText>
            </p>
          )}
          {loading && <RailRowSkeletons label="Loading grader configs..." count={3} />}
          {configs.map((config) => (
            <AppLink key={config.id} href={`${GRADE_CONFIGS_HREF}/${config.id}`} className={styles.configRow}>
              <span className={styles.rowMain}>
                <span className={styles.ladderTitle}>{config.name}</span>
                <span className={styles.rowSub}>{config.detail}</span>
              </span>
              <span className={styles.configChevron}>
                <ChevronRightIcon />
              </span>
            </AppLink>
          ))}
          <AppLink href={GRADE_CONFIGS_HREF} className={`${styles.textLink} ${styles.manageLink}`}>
            Manage grader configs →
          </AppLink>
        </section>
      </div>
      {createCourseModal}
    </div>
  );
}
