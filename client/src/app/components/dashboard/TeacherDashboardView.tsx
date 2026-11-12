import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRightIcon } from "../header/icons";
import { COURSE_ICONS } from "./courseIcons";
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

function StatIcon({ children }: { children: ReactNode }) {
  return (
    <svg className={styles.statIcon} width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      {children}
    </svg>
  );
}

function reviewSentence(count: number | null): string {
  if (count === null) return "Let's move learning forward.";
  if (count === 0) return "You're all caught up. Let's move learning forward.";
  return `${plural(count, "submission")} ${count === 1 ? "needs" : "need"} your review. Let's move learning forward.`;
}

export function TeacherDashboardView({
  userName,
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

  const studentsHref = courses.length > 0 ? `/teacher/courses/${courses[0].id}/students` : COURSES_HREF;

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
          <h1 className={styles.welcomeTitle}>Welcome back, {userName}!</h1>
          <p className={styles.welcomeNote}>{reviewSentence(stats.needsGrading)}</p>
        </section>

        <section className={styles.stats} aria-label="Summary">
          <div className={styles.statCard}>
            <div className={styles.statTop}>
              <span>Enrolled students</span>
              <StatIcon>
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" />
              </StatIcon>
            </div>
            <p className={styles.statValue}>{stats.students ?? "—"}</p>
            <Link href={studentsHref} className={styles.statLink}>
              View students
            </Link>
          </div>

          <div className={styles.statCard}>
            <div className={styles.statTop}>
              <span>Requires grading</span>
              <StatIcon>
                <rect x="5" y="4" width="14" height="17" rx="2" />
                <path d="M9 4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1H9z" />
                <polyline points="9 13 11 15 15 11" />
              </StatIcon>
            </div>
            <p className={`${styles.statValue} ${styles.statValueAccent}`}>{stats.needsGrading ?? "—"}</p>
            <Link href={graderHref ?? COURSES_HREF} className={styles.statLink}>
              {graderHref ? "Open grader" : "View assignments"}
            </Link>
          </div>

          <div className={styles.statCard}>
            <div className={styles.statTop}>
              <span>Active assignments</span>
              <StatIcon>
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <polyline points="10 13 8 15 10 17" />
                <polyline points="14 13 16 15 14 17" />
              </StatIcon>
            </div>
            <p className={styles.statValue}>{loading ? "—" : stats.activeAssignments}</p>
            <p className={styles.statSub}>{plural(stats.deadlinesToday, "deadline")} today</p>
          </div>

          <div className={styles.statCard}>
            <div className={styles.statTop}>
              <span>Grading runs</span>
              <StatIcon>
                <circle cx="12" cy="12" r="10" />
                <polygon points="10 8 16 12 10 16" />
              </StatIcon>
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
            {courses.length > 0 && <span className={styles.badge}>{courses.length} teaching</span>}
            <button type="button" className={styles.createCourse} onClick={onAddCourse} title="Add a new course">
              + Create course
            </button>
          </div>
          {courses.length === 0 ? (
            <p className={styles.emptyCard}>{loading ? "Loading courses…" : "No courses yet"}</p>
          ) : (
            <div className={styles.courses}>
              {courses.map((course, index) => (
                <Link key={course.id} href={`/teacher/courses/${course.id}`} className={styles.courseCard}>
                  <span className={styles.courseTop}>
                    <svg
                      className={styles.courseIcon}
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      {COURSE_ICONS[index % COURSE_ICONS.length]}
                    </svg>
                    <span className={styles.courseLabel}>{course.label}</span>
                    <span className={styles.courseArrow}>
                      <ArrowUpRightIcon size={15} />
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
              {loading ? "Loading assignments…" : "No upcoming assignments."}
            </p>
          ) : (
            <div className={styles.table}>
              <div className={`${styles.row} ${styles.rowHead}`}>
                <span>Assignment / course</span>
                <span className={styles.statusColumn}>Submissions</span>
                <span>Due date</span>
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
            <p className={styles.emptyCard}>{loading ? "Loading grading runs…" : "No grading runs yet."}</p>
          ) : (
            <div className={styles.table}>
              <div className={`${styles.row} ${styles.runsRow} ${styles.rowHead}`}>
                <span>Assignment / course</span>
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
            <p className={styles.railMeta}>Users, grading workers, errors and jobs across the platform.</p>
            <Link href={platformHref} className={`${styles.textLink} ${styles.manageLink}`}>
              Open admin dashboard →
            </Link>
          </section>
        )}

        <section className={styles.railCard} aria-label="Grade configs">
          <div className={styles.cardHead}>
            <h2 className={styles.railTitle}>Grade configs</h2>
            <StatIcon>
              <line x1="4" y1="7" x2="20" y2="7" />
              <line x1="4" y1="12" x2="20" y2="12" />
              <line x1="4" y1="17" x2="20" y2="17" />
              <line x1="15" y1="4" x2="15" y2="10" />
              <line x1="8" y1="9" x2="8" y2="15" />
              <line x1="17" y1="14" x2="17" y2="20" />
            </StatIcon>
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
