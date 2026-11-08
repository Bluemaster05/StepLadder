import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRightIcon } from "../header/icons";
import { StudentDashboardCalendar } from "./StudentDashboardCalendar";
import type { StudentAssignment, StudentCourse, StudentFeedback } from "./types";
import styles from "./StudentDashboard.module.css";

const UPCOMING_LIMIT = 4;
const LADDER_LIMIT = 4;
const DAY_MS = 24 * 60 * 60 * 1000;

const COURSE_ICONS: ReactNode[] = [
  <>
    <polyline points="4 17 10 11 4 5" />
    <line x1="12" y1="19" x2="20" y2="19" />
  </>,
  <>
    <polyline points="16 18 22 12 16 6" />
    <polyline points="8 6 2 12 8 18" />
  </>,
  <>
    <line x1="6" y1="3" x2="6" y2="15" />
    <circle cx="18" cy="6" r="3" />
    <circle cx="6" cy="18" r="3" />
    <path d="M18 9a9 9 0 0 1-9 9" />
  </>,
];

export interface StudentDashboardViewProps {
  userName: string;
  /** Null until the browser's date is known */
  today: Date | null;
  loading: boolean;
  courses: StudentCourse[];
  assignments: StudentAssignment[];
  feedback: StudentFeedback | null;
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

function assignmentHref(item: { courseRole: string; courseId: number }, assignmentId: number): string {
  return `/${item.courseRole}/courses/${item.courseId}/assignments/${assignmentId}`;
}

function relativeDay(date: Date, today: Date): string {
  const days = Math.round((startOfDay(today) - startOfDay(date)) / DAY_MS);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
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

  const ladder =
    todayStart === null
      ? []
      : assignments
          .filter((assignment) => {
            if (!assignment.dueDate) return false;
            const day = startOfDay(new Date(assignment.dueDate));
            return day >= todayStart && day < todayStart + 7 * DAY_MS;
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
          <StudentDashboardCalendar today={today} assignments={assignments} />
        ) : (
          <div className={styles.railPlaceholder} />
        )}

        <section className={styles.railCard} aria-label="On the ladder">
          <h2 className={styles.railTitle}>On the ladder</h2>
          <p className={styles.railMeta}>Next 7 days</p>
          {ladder.length === 0 ? (
            <p className={styles.ladderEmpty}>
              {loading ? "Loading…" : "Nothing due in the next 7 days."}
            </p>
          ) : (
            ladder.map((assignment) => {
              const due = new Date(assignment.dueDate as string);
              const dueToday = startOfDay(due) === todayStart;
              const day = dueToday
                ? "Today"
                : due.toLocaleDateString("en-US", { weekday: "long" });
              return (
                <Link
                  key={assignment.id}
                  href={assignmentHref(assignment, assignment.id)}
                  className={styles.ladderItem}
                >
                  <span className={styles.ladderDate}>
                    <small>{due.toLocaleDateString("en-US", { month: "short" })}</small>
                    {String(due.getDate()).padStart(2, "0")}
                  </span>
                  <span className={styles.rowMain}>
                    <span className={styles.ladderTitle}>{assignment.title}</span>
                    <span className={styles.rowSub}>
                      {assignment.courseTitle} · {day}
                    </span>
                    <span className={dueToday ? styles.ladderDueToday : styles.rowSub}>
                      {formatTime(due)}
                      {dueToday && " · Due today"}
                    </span>
                  </span>
                </Link>
              );
            })
          )}
        </section>
      </div>
    </div>
  );
}
