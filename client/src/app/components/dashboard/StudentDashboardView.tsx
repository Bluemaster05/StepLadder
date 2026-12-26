"use client";

import { CalendarSkeleton, CourseCardSkeletons, NextStepSkeleton, UpcomingRowSkeletons } from "./DashboardSkeletons";
import { LoadingText, Skeleton, useRevealClass } from "@/app/components/skeleton";
import { useState } from "react";
import { AppLink } from "@/app/components/app-link";
import { ArrowUpRightIcon } from "../header/icons";
import { courseIconFor } from "./courseIcons";
import { DashboardCalendar } from "./DashboardCalendar";
import { DashboardLadder, type LadderEntry } from "./DashboardLadder";
import {
  DAY_MS,
  dueCountdown,
  formatTime,
  relativeDay,
  shortDate,
  startOfDay,
  type StudentAssignment,
  type StudentCourse,
  type StudentFeedback,
} from "./types";
import { ShowMore } from "@/app/components/pager";
import { TruncatedText } from "@/app/components/tooltip";
import { useShownCourses } from "./useShownCourses";
import styles from "./DashboardPanels.module.css";
import { LoadError } from "@/app/components/load-error";

const UPCOMING_LIMIT = 4;
const LADDER_LIMIT = 4;

export interface StudentDashboardViewProps {
  userName: string;
  /** Null until the browser's date is known */
  today: Date | null;
  loading: boolean;
  /** Why what the page is about couldn't be loaded */
  loadError: string | null;
  onRetry: () => void;
  courses: StudentCourse[];
  assignments: StudentAssignment[];
  feedback: StudentFeedback | null;
}

function assignmentHref(item: { courseRole: string; courseId: number }, assignmentId: number): string {
  return `/${item.courseRole}/courses/${item.courseId}/assignments/${assignmentId}`;
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

export function StudentDashboardView({
  userName: _userName,
  today,
  loading,
  loadError,
  onRetry,
  courses,
  assignments,
  feedback,
}: StudentDashboardViewProps) {
  const reveal = useRevealClass(loading);
  const { shownCourses, toggle } = useShownCourses(courses);
  const [showAllUpcoming, setShowAllUpcoming] = useState(false);
  const takesCourses = courses.some((course) => course.role === "student");
  const toGrade = courses.reduce((sum, course) => sum + course.needsGrading, 0);
  const shownAssignments = showAllUpcoming ? assignments : assignments.slice(0, UPCOMING_LIMIT);
  const summary = [
    plural(courses.length, "course"),
    assignments.length > 0 ? plural(assignments.length, "open assignment") : "",
    toGrade > 0 ? `${plural(toGrade, "submission")} to grade` : "",
    assignments.length === 0 && toGrade === 0 ? "All caught up" : "",
  ]
    .filter(Boolean)
    .join(" · ");
  void _userName;
  const todayStart = today ? startOfDay(today) : null;

  const isOverdue = (assignment: StudentAssignment) =>
    todayStart !== null &&
    assignment.dueDate !== null &&
    startOfDay(new Date(assignment.dueDate)) < todayStart;

  const nextAssignment = assignments.find((assignment) => !isOverdue(assignment)) ?? assignments[0];
  const nextDue = nextAssignment?.dueDate ? new Date(nextAssignment.dueDate) : null;
  const nextCountdown = nextAssignment ? dueCountdown(nextAssignment.dueDate, today) : null;
  const nextDueToday = nextDue !== null && startOfDay(nextDue) === todayStart;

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

  if (loadError) {
    return (
      <div className={styles.page}>
        <div className={styles.mainColumn}>
          <h1 className={styles.welcomeTitle}>Overview</h1>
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
            <h1 className={styles.welcomeTitle}>Overview</h1>
            <p className={styles.welcomeNote}>
              <LoadingText loading={loading} width="32ch">
                {courses.length > 0 ? summary : "No courses enrolled yet"}
              </LoadingText>
            </p>
          </div>
        </header>

        {loading && <NextStepSkeleton />}
        {nextAssignment && (
          <section className={`${styles.nextStepCard} ${reveal}`} aria-label="Up next">
            <div className={styles.nextStepCopy}>
              <div className={styles.nextStepMeta}>
                <span>Up next</span>
                <span>·</span>
                <span>{nextAssignment.courseTitle}</span>
                {isOverdue(nextAssignment) && <span className={styles.overdueBadge}>Overdue</span>}
                {nextCountdown && <span className={styles.badge}>{nextCountdown}</span>}
              </div>
              <h2 className={styles.nextStepTitle}>{nextAssignment.title}</h2>
              <p className={styles.nextStepDue}>
                {nextDue
                  ? `Due ${
                      nextDueToday
                        ? "today"
                        : shortDate(nextDue)
                    } at ${formatTime(nextDue)}`
                  : "No due date"}
              </p>
            </div>
            <AppLink
              href={assignmentHref(nextAssignment, nextAssignment.id)}
              className={styles.primaryButton}
            >
              {nextAssignment.status === "in-progress" ? "Continue assignment" : "Open assignment"}
              <ArrowUpRightIcon size={14} />
            </AppLink>
          </section>
        )}

        <section aria-label="My courses">
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>My courses</h2>
            {loading && (
              <span className={styles.sectionCount}>
                <Skeleton width="7ch" />
              </span>
            )}
            {courses.length > 0 && <span className={styles.sectionCount}>{courses.length} total</span>}
          </div>
          {loading ? (
            <CourseCardSkeletons />
          ) : courses.length === 0 ? (
            <p className={styles.emptyCard}>No courses yet</p>
          ) : (
            <>
              <div className={`${styles.courses} ${reveal}`}>
                {shownCourses.map((course) => (
                  <AppLink
                    key={course.id}
                    href={`/${course.role}/courses/${course.id}`}
                    className={styles.courseCard}
                  >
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
                      {course.role === "ta" && <span className={styles.badge}>TA</span>}
                      <span className={styles.courseArrow}>
                        <ArrowUpRightIcon size={14} />
                      </span>
                    </span>
                    <span className={styles.courseTitle}>{course.title}</span>
                    {(course.term || course.needsGrading > 0) && (
                      <span className={styles.courseTerm}>
                        {[course.term, course.needsGrading > 0 ? `${course.needsGrading} to grade` : ""]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    )}
                  </AppLink>
                ))}
              </div>
              {toggle && <ShowMore onClick={toggle.onClick}>{toggle.label}</ShowMore>}
            </>
          )}
        </section>

        {(takesCourses || courses.length === 0) && (
          <section aria-label="Upcoming assignments">
            <div className={styles.sectionHead}>
              <h2 className={styles.sectionTitle}>Upcoming assignments</h2>
              {assignments.length > 0 && (
                <span className={styles.sectionCount}>{assignments.length} total</span>
              )}
            </div>
            {!loading && assignments.length === 0 ? (
              <p className={styles.emptyCard}>All caught up</p>
            ) : (
              <div className={styles.table}>
                <div className={`${styles.row} ${styles.rowHead}`}>
                  <span>Assignment</span>
                  <span className={styles.statusColumn}>Status</span>
                  <span className={styles.dueCell}>Due</span>
                </div>
                {loading && <UpcomingRowSkeletons />}
                {shownAssignments.map((assignment) => {
                  const due = assignment.dueDate ? new Date(assignment.dueDate) : null;
                  const dueToday = due !== null && startOfDay(due) === todayStart;
                  const overdue = isOverdue(assignment);
                  const countdown = dueCountdown(assignment.dueDate, today);
                  return (
                    <AppLink
                      key={assignment.id}
                      href={assignmentHref(assignment, assignment.id)}
                      className={styles.row}
                    >
                      <span className={styles.rowMain}>
                        <span className={styles.rowTitle}>{assignment.title}</span>
                        <span className={styles.rowSub}>{assignment.courseTitle}</span>
                      </span>
                      <span className={`${styles.statusColumn} ${styles.statusStack}`}>
                        {overdue ? (
                          <span className={styles.overdueBadge}>Overdue</span>
                        ) : assignment.status === "in-progress" ? (
                          <span className={styles.statusInline}>
                            <i className={`${styles.statusDot} ${styles.statusDotActive}`} aria-hidden="true" />
                            In progress
                          </span>
                        ) : assignment.status ? (
                          <span className={`${styles.statusInline} ${styles.statusInlineMuted}`}>
                            <i className={styles.statusDot} aria-hidden="true" />
                            Not started
                          </span>
                        ) : null}
                        {countdown && <span className={styles.badge}>{countdown}</span>}
                      </span>
                      <span className={styles.dueCell}>
                        {due ? (
                          <>
                            <span className={dueToday ? styles.dueToday : styles.dueDate}>
                              {dueToday
                                ? "Today"
                                : shortDate(due)}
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
            {assignments.length > UPCOMING_LIMIT && (
              <ShowMore onClick={() => setShowAllUpcoming((shown) => !shown)}>
                {showAllUpcoming ? "Show fewer" : `Show all ${assignments.length} assignments`}
              </ShowMore>
            )}
          </section>
        )}

        {feedback && today && (
          <section className={styles.feedback} aria-label="Latest feedback">
            <svg className={styles.feedbackIcon} width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              <line x1="8" y1="8" x2="16" y2="8" />
              <line x1="8" y1="12" x2="14" y2="12" />
            </svg>
            <div className={styles.feedbackCopy}>
              <p className={styles.rowTitle}>Feedback on {feedback.assignmentTitle}</p>
              <TruncatedText className={styles.feedbackLine}>
                {`${feedback.graderName} · “${feedback.excerpt}” · ${relativeDay(new Date(feedback.date), today)}`}
              </TruncatedText>
            </div>
            <AppLink href={assignmentHref(feedback, feedback.assignmentId)} className={styles.textLink}>
              Read →
            </AppLink>
          </section>
        )}
      </div>

      <div className={styles.rail}>
        {today ? (
          <DashboardCalendar
            today={today}
            deadlines={assignments.flatMap(({ id, title, courseId, courseTitle, courseRole, dueDate }) =>
              dueDate
                ? [{ id, title, courseTitle, dueDate, href: assignmentHref({ courseRole, courseId }, id) }]
                : []
            )}
            legend="Assignment due"
          />
        ) : (
          <CalendarSkeleton />
        )}
        <DashboardLadder today={today} loading={loading} entries={ladder} />
      </div>
    </div>
  );
}
