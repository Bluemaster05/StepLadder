import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRightIcon } from "../header/icons";
import { courseIconFor } from "./courseIcons";
import { DashboardCalendar } from "./DashboardCalendar";
import { DashboardLadder, type LadderEntry } from "./DashboardLadder";
import {
  DAY_MS,
  TEACHER_UPCOMING_LIMIT,
  formatTime,
  startOfDay,
  type GradeConfigSummary,
  type GradingRunGroup,
  type TeacherAssignment,
  type TeacherCourse,
  type TeacherDashboardStats,
} from "./types";
import styles from "./DashboardPanels.module.css";

const LADDER_LIMIT = 4;
const COURSES_HREF = "/teacher/courses";
const GRADE_CONFIGS_HREF = "/teacher/grader-configs";

const RUN_STATUS_LABEL: Record<GradingRunGroup["status"], string> = {
  running: "Running",
  completed: "Completed",
  "needs-retry": "Needs retry",
};

export interface TeacherDashboardViewProps {
  userName: string;
  /** Null until the browser's date is known */
  today: Date | null;
  loading: boolean;
  courses: TeacherCourse[];
  upcoming: TeacherAssignment[];
  deadlines: string[];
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

function reviewSentence(count: number | null): string {
  if (count === null) return "Courses, deadlines, and grading queues";
  if (count === 0) return "All submissions reviewed";
  return `${plural(count, "submission")} waiting for review`;
}

export function TeacherDashboardView({
  userName: _userName,
  today,
  loading,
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

  const studentsHref = "/teacher/students";

  return (
    <div className={styles.page}>
      <div className={styles.mainColumn}>
        <section className={`${styles.welcome} ${styles.welcomeCompact}`}>
          <p className={styles.welcomeDate}>
            {today?.toLocaleDateString("en-US", {
              weekday: "long",
              month: "long",
              day: "numeric",
              year: "numeric",
            })}
          </p>
          <h1 className={styles.welcomeTitle}>Teaching overview</h1>
          <p className={styles.welcomeNote}>{reviewSentence(stats.needsGrading)}</p>
        </section>

        <section className={styles.stats} aria-label="Summary">
          <div className={styles.statCard}>
            <div className={styles.statTop}>
              <span>Enrolled students</span>
            </div>
            <p className={styles.statValue}>{stats.students ?? "—"}</p>
            <Link href={studentsHref} className={styles.statLink}>
              View students
            </Link>
          </div>

          <div className={styles.statCard}>
            <div className={styles.statTop}>
              <span>Requires grading</span>
            </div>
            <p className={`${styles.statValue} ${styles.statValueAccent}`}>{stats.needsGrading ?? "—"}</p>
            <Link href={graderHref ?? COURSES_HREF} className={styles.statLink}>
              {graderHref ? "Open grader" : "View assignments"}
            </Link>
          </div>

          <div className={styles.statCard}>
            <div className={styles.statTop}>
              <span>Active assignments</span>
            </div>
            <p className={styles.statValue}>{loading ? "—" : stats.activeAssignments}</p>
            <p className={styles.statSub}>{plural(stats.deadlinesToday, "deadline")} today</p>
          </div>

          <div className={styles.statCard}>
            <div className={styles.statTop}>
              <span>Grading runs</span>
            </div>
            <p className={styles.statValue}>{stats.runs ?? "—"}</p>
            <p className={styles.statSub}>
              {stats.running} running · {stats.failed} {stats.failed === 1 ? "needs" : "need"} retry
            </p>
          </div>
        </section>

        <section aria-label="My courses">
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>My courses</h2>
            {courses.length > 0 && <span className={styles.sectionCount}>{courses.length} teaching</span>}
            <button type="button" className={styles.createCourse} onClick={onAddCourse} title="Add a new course">
              + Create course
            </button>
          </div>
          {courses.length === 0 ? (
            <p className={styles.emptyCard}>{loading ? "Loading courses…" : "No courses yet"}</p>
          ) : (
            <div className={styles.courses}>
              {courses.map((course) => (
                <Link key={course.id} href={`/teacher/courses/${course.id}`} className={styles.courseCard}>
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
                </Link>
              ))}
            </div>
          )}
        </section>

        <section aria-label="Upcoming assignments">
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>Upcoming assignments</h2>
            <Link href={COURSES_HREF} className={styles.textLink}>
              View all {upcoming.length} →
            </Link>
          </div>
          {upcoming.length === 0 ? (
            <p className={styles.emptyCard}>
              {loading ? "Loading assignments…" : "No upcoming assignments"}
            </p>
          ) : (
            <div className={styles.table}>
              <div className={`${styles.row} ${styles.rowHead}`}>
                <span>Assignment</span>
                <span className={styles.statusColumn}>Submissions</span>
                <span>Due</span>
              </div>
              {upcoming.slice(0, TEACHER_UPCOMING_LIMIT).map((assignment) => {
                const due = assignment.dueDate ? new Date(assignment.dueDate) : null;
                const dueToday = due !== null && startOfDay(due) === todayStart;
                return (
                  <Link key={assignment.id} href={assignmentHref(assignment)} className={styles.row}>
                    <span className={styles.rowMain}>
                      <span className={styles.rowTitle}>{assignment.title}</span>
                      <span className={styles.rowSub}>{assignment.courseTitle}</span>
                    </span>
                    <span className={styles.statusColumn}>
                      {assignment.submitted !== null && (
                        <>
                          <span className={styles.dueDate}>
                            {assignment.submitted} / {assignment.totalStudents}
                          </span>
                          <span className={styles.rowSub}>submitted</span>
                        </>
                      )}
                    </span>
                    <span>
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
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        <section aria-label="Grading runs">
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>Grading runs</h2>
            <Link href="/teacher/grading-runs" className={styles.textLink}>
              View all runs →
            </Link>
          </div>
          {gradingRuns.length === 0 ? (
            <p className={styles.emptyCard}>{loading ? "Loading grading runs…" : "No grading runs yet"}</p>
          ) : (
            <div className={styles.table}>
              <div className={`${styles.row} ${styles.runsRow} ${styles.rowHead}`}>
                <span>Assignment</span>
                <span className={styles.statusColumn}>Status</span>
                <span>Progress</span>
              </div>
              {gradingRuns.map((group) => (
                <Link
                  key={group.assignmentId}
                  href={`/teacher/courses/${group.courseId}/assignments/${group.assignmentId}/grading-runs`}
                  className={`${styles.row} ${styles.runsRow}`}
                >
                  <span className={styles.rowMain}>
                    <span className={styles.rowTitle}>{group.title}</span>
                    <span className={styles.rowSub}>{group.courseTitle}</span>
                  </span>
                  <span className={styles.statusColumn}>
                    <span className={styles.badge}>{RUN_STATUS_LABEL[group.status]}</span>
                  </span>
                  <span>
                    <span className={styles.dueDate}>
                      {group.graded} / {group.total} graded
                    </span>
                    {group.status === "running" && (
                      <span
                        className={styles.progressTrack}
                        role="progressbar"
                        aria-valuenow={Math.round((group.graded / group.total) * 100)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <span
                          className={styles.progressFill}
                          style={{ width: `${(group.graded / group.total) * 100}%` }}
                        />
                      </span>
                    )}
                    <span className={styles.rowSub}>{group.detail}</span>
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className={styles.rail}>
        {today ? (
          <DashboardCalendar today={today} deadlines={deadlines} legend="Assignment submission deadline" />
        ) : (
          <div className={styles.railPlaceholder} />
        )}
        <DashboardLadder today={today} loading={loading} entries={ladder} />

        {platformHref && (
          <section className={styles.railCard} aria-label="Platform overview">
            <div className={styles.cardHead}>
              <h2 className={styles.railTitle}>Platform overview</h2>
            </div>
            <p className={styles.railMeta}>Users, grading workers, errors, and jobs</p>
            <Link href={platformHref} className={`${styles.textLink} ${styles.manageLink}`}>
              Open admin dashboard →
            </Link>
          </section>
        )}

        <section className={styles.railCard} aria-label="Grade configs">
          <div className={styles.cardHead}>
            <h2 className={styles.railTitle}>Grade configs</h2>
          </div>
          {configCount !== null && <p className={styles.railMeta}>{plural(configCount, "config")}</p>}
          {configs.map((config) => (
            <Link key={config.id} href={`${GRADE_CONFIGS_HREF}/${config.id}`} className={styles.configRow}>
              <span className={styles.rowMain}>
                <span className={styles.ladderTitle}>{config.name}</span>
                <span className={styles.rowSub}>{config.detail}</span>
              </span>
              <span className={styles.configChevron} aria-hidden="true">
                ›
              </span>
            </Link>
          ))}
          <Link href={GRADE_CONFIGS_HREF} className={`${styles.textLink} ${styles.manageLink}`}>
            Manage grade configs →
          </Link>
        </section>
      </div>
      {createCourseModal}
    </div>
  );
}
