import Link from "next/link";
import { ArrowUpRightIcon } from "../header/icons";
import { COURSE_ICONS } from "./courseIcons";
import { DashboardCalendar } from "./DashboardCalendar";
import { DashboardLadder, type LadderEntry } from "./DashboardLadder";
import {
  DAY_MS,
  formatTime,
  relativeDay,
  startOfDay,
  type StudentAssignment,
  type StudentCourse,
  type StudentFeedback,
} from "./types";
import styles from "./DashboardPanels.module.css";

const UPCOMING_LIMIT = 4;
const LADDER_LIMIT = 4;

export interface StudentDashboardViewProps {
  userName: string;
  /** Null until the browser's date is known */
  today: Date | null;
  loading: boolean;
  courses: StudentCourse[];
  assignments: StudentAssignment[];
  feedback: StudentFeedback | null;
}

function assignmentHref(item: { courseRole: string; courseId: number }, assignmentId: number): string {
  return `/${item.courseRole}/courses/${item.courseId}/assignments/${assignmentId}`;
}

export function StudentDashboardView({
  userName,
  today,
  loading,
  courses,
  assignments,
  feedback,
}: StudentDashboardViewProps) {
  const todayStart = today ? startOfDay(today) : null;

  const isOverdue = (assignment: StudentAssignment) =>
    todayStart !== null &&
    assignment.dueDate !== null &&
    startOfDay(new Date(assignment.dueDate)) < todayStart;

  const nextAssignment = assignments.find((assignment) => !isOverdue(assignment)) ?? assignments[0];

  const ladder: LadderEntry[] =
    todayStart === null
      ? []
      : assignments
          .flatMap((assignment) => {
            if (!assignment.dueDate) return [];
            const due = new Date(assignment.dueDate);
            const day = startOfDay(due);
            if (day < todayStart || day >= todayStart + 7 * DAY_MS) return [];
            const dayName =
              day === todayStart ? "Today" : due.toLocaleDateString("en-US", { weekday: "long" });
            return [
              {
                id: assignment.id,
                title: assignment.title,
                detail: `${assignment.courseTitle} · ${dayName}`,
                dueDate: assignment.dueDate,
                href: assignmentHref(assignment, assignment.id),
              },
            ];
          })
          .slice(0, LADDER_LIMIT);

  return (
    <div className={styles.page}>
      <div className={styles.mainColumn}>
        <section className={styles.welcome}>
          <p className={styles.welcomeDate}>
            {today?.toLocaleDateString("en-US", {
              weekday: "long",
              month: "long",
              day: "numeric",
              year: "numeric",
            })}
          </p>
          <h1 className={styles.welcomeTitle}>Welcome back, {userName}!</h1>
          {nextAssignment ? (
            <Link
              href={assignmentHref(nextAssignment, nextAssignment.id)}
              className={styles.welcomeLink}
            >
              Continue {nextAssignment.title} →
            </Link>
          ) : (
            <p className={styles.welcomeNote}>Let&apos;s take your next step.</p>
          )}
        </section>

        <section aria-label="My courses">
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>My courses</h2>
            {courses.length > 0 && <span className={styles.badge}>{courses.length} enrolled</span>}
          </div>
          {courses.length === 0 ? (
            <p className={styles.emptyCard}>{loading ? "Loading courses…" : "No courses yet"}</p>
          ) : (
            <div className={styles.courses}>
              {courses.map((course, index) => (
                <Link
                  key={course.id}
                  href={`/${course.role}/courses/${course.id}`}
                  className={styles.courseCard}
                >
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
                    {course.role === "ta" && <span className={styles.badge}>TA</span>}
                    <span className={styles.courseArrow}>
                      <ArrowUpRightIcon size={15} />
                    </span>
                  </span>
                  <span className={styles.courseTitle}>{course.title}</span>
                  {course.term && <span className={styles.courseTerm}>{course.term}</span>}
                </Link>
              ))}
            </div>
          )}
        </section>

        <section aria-label="Upcoming assignments">
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>Upcoming assignments</h2>
            <Link href="/student/courses" className={styles.textLink}>
              View all →
            </Link>
          </div>
          {assignments.length === 0 ? (
            <p className={styles.emptyCard}>
              {loading ? "Loading assignments…" : "You're all caught up."}
            </p>
          ) : (
            <div className={styles.table}>
              <div className={`${styles.row} ${styles.rowHead}`}>
                <span>Assignment / course</span>
                <span className={styles.statusColumn}>Status</span>
                <span>Due date</span>
              </div>
              {assignments.slice(0, UPCOMING_LIMIT).map((assignment) => {
                const due = assignment.dueDate ? new Date(assignment.dueDate) : null;
                const dueToday = due !== null && startOfDay(due) === todayStart;
                return (
                  <Link
                    key={assignment.id}
                    href={assignmentHref(assignment, assignment.id)}
                    className={styles.row}
                  >
                    <span className={styles.rowMain}>
                      <span className={styles.rowTitle}>{assignment.title}</span>
                      <span className={styles.rowSub}>{assignment.courseTitle}</span>
                    </span>
                    <span className={styles.statusColumn}>
                      {isOverdue(assignment) ? (
                        <span className={styles.overdueBadge}>Overdue</span>
                      ) : assignment.status ? (
                        <span className={styles.badge}>
                          {assignment.status === "in-progress" ? "In progress" : "Not started"}
                        </span>
                      ) : null}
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

        {feedback && today && (
          <section className={styles.feedback} aria-label="Latest feedback">
            <svg className={styles.feedbackIcon} width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              <line x1="8" y1="8" x2="16" y2="8" />
              <line x1="8" y1="12" x2="14" y2="12" />
            </svg>
            <div className={styles.feedbackCopy}>
              <p className={styles.rowTitle}>Feedback on {feedback.assignmentTitle}</p>
              <p className={styles.feedbackLine}>
                {feedback.graderName} · “{feedback.excerpt}” · {relativeDay(new Date(feedback.date), today)}
              </p>
            </div>
            <Link href={assignmentHref(feedback, feedback.assignmentId)} className={styles.textLink}>
              Read →
            </Link>
          </section>
        )}
      </div>

      <div className={styles.rail}>
        {today ? (
          <DashboardCalendar
            today={today}
            deadlines={assignments.flatMap((assignment) => (assignment.dueDate ? [assignment.dueDate] : []))}
            legend="Assignment due"
          />
        ) : (
          <div className={styles.railPlaceholder} />
        )}
        <DashboardLadder today={today} loading={loading} entries={ladder} />
      </div>
    </div>
  );
}
