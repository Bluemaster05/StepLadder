import type { ReactNode } from "react";
import Link from "next/link";
import type {
  CourseItem,
  DashboardRole,
  InProgressAssignment,
  RecentSubmission,
  SubmissionStatus,
} from "./types";
import { AddCourseLink } from "./AddCourseLink";
import styles from "@/app/(app)/dashboard/dashboard.module.css";

export interface DashboardViewProps {
  userName: string;
  courses: CourseItem[];
  inProgress: InProgressAssignment | null;
  recentSubmission: RecentSubmission;
  onAddCourse?: () => void;
  createCourseModal?: ReactNode;
}

export function DashboardView({
  userName,
  courses,
  inProgress,
  recentSubmission,
  onAddCourse,
  createCourseModal,
}: DashboardViewProps) {
  function getRoleDotClass(role: DashboardRole) {
    if (role === "teacher") return styles.roleDotTeacher;
    if (role === "ta") return styles.roleDotTa;
    return styles.roleDotStudent;
  }

  function getStatusDotClass(status: SubmissionStatus) {
    if (status === "incomplete") return styles.statusDotIncomplete;
    if (status === "overdue") return styles.statusDotOverdue;
    if (status === "not-started") return styles.statusDotNotStarted;
    return styles.statusDotComplete;
  }

  return (
    <div className={styles.dashboardContainer}>
      {/* Page Title with underline touching title and spanning full main-content width */}
      <div className={styles.titleWrapper}>
        <h1 className={styles.title}>Hello, {userName}</h1>
        <div className={styles.titleUnderline} aria-hidden="true" />
      </div>

      {/* Main Content Grid: Courses on left, Stacked panels on right */}
      <div className={styles.contentGrid}>
        {/* Left Column: Courses Section */}
        <section className={styles.sectionColumn} aria-label="Courses section">
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionHeadingInHeader}>Courses</h2>
            {onAddCourse && <AddCourseLink onAddCourse={onAddCourse} />}
          </div>
          <div className={styles.coursesList}>
            {courses.length === 0 ? (
              <div className={styles.emptyCourses}>No courses yet</div>
            ) : (
              courses.map((course) => (
                <Link
                  key={course.id}
                  href={`/${course.role}/courses/${course.id}`}
                  className={styles.courseCard}
                >
                  <span className={styles.courseTitle}>{course.title}</span>
                  <span className={styles.courseSequence}>{course.sequence}</span>
                  <div className={styles.roleIndicator}>
                    <span
                      className={`${styles.roleDot} ${getRoleDotClass(course.role)}`}
                      aria-hidden="true"
                    />
                    <span className={styles.roleText}>{course.role}</span>
                  </div>
                </Link>
              ))
            )}
          </div>
        </section>

        {/* Right Column: Stacked Panels */}
        <div className={styles.rightColumn}>
          {/* Panel 1: Continue working */}
          <section
            className={styles.panelWrapper}
            aria-label="Continue working section"
          >
            <h2 className={styles.panelHeading}>Continue working</h2>
            {inProgress ? (
              <Link
                href={`/${inProgress.courseRole}/courses/${inProgress.courseId}/assignments/${inProgress.id}`}
                className={styles.assignmentCard}
              >
                <span className={styles.assignmentTitle}>{inProgress.name}</span>
                <span className={styles.stepSubtitle}>
                  Current Step: {inProgress.currentStep}
                </span>
                <div className={styles.progressRow}>
                  <div
                    className={styles.progressBarTrack}
                    role="progressbar"
                    aria-valuenow={inProgress.progressPercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className={styles.progressBarFill}
                      style={{ width: `${inProgress.progressPercent}%` }}
                    />
                  </div>
                  <span className={styles.progressLabel}>
                    {inProgress.progressPercent}% complete
                  </span>
                </div>
              </Link>
            ) : (
              <div className={styles.emptyCard}>No assignments yet</div>
            )}
          </section>

          {/* Panel 2: Recent submissions */}
          <section
            className={styles.panelWrapper}
            aria-label="Recent submissions section"
          >
            <h2 className={styles.panelHeading}>Recent submissions</h2>
            <Link
              href={`/${recentSubmission.courseRole}/courses/${recentSubmission.courseId}/assignments/${recentSubmission.assignmentId}`}
              className={styles.assignmentCard}
            >
              <span className={styles.assignmentTitle}>
                {recentSubmission.assignmentName}
              </span>
              <span className={styles.stepSubtitle}>
                {recentSubmission.stepName}
              </span>
              <div className={styles.submissionMetaRow}>
                <span className={styles.submissionDate}>
                  Submitted: {recentSubmission.submittedDate}
                </span>
                <div className={styles.statusIndicator}>
                  <span
                    className={`${styles.statusDot} ${getStatusDotClass(
                      recentSubmission.status
                    )}`}
                    aria-hidden="true"
                  />
                  <span className={styles.statusText}>
                    {recentSubmission.statusLabel}
                  </span>
                </div>
              </div>
            </Link>
          </section>
        </div>
      </div>
      {createCourseModal}
    </div>
  );
}

