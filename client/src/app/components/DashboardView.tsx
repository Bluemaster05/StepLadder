"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getProfile } from "@/lib/api/auth.api";
import { getCourses } from "@/lib/api/courses.api";
import { getAssignments } from "@/lib/api/assignments.api";
import { getSubmissions } from "@/lib/api/submissions.api";
import styles from "@/app/(app)/dashboard/dashboard.module.css";

interface CourseItem {
  id: number;
  title: string;
  sequence: string;
  role: "student" | "ta" | "teacher";
}

interface InProgressAssignment {
  id: number;
  courseId: number;
  name: string;
  currentStep: string;
  progressPercent: number;
  courseRole: "student" | "ta" | "teacher";
}

interface RecentSubmission {
  id: number;
  assignmentId: number;
  courseId: number;
  assignmentName: string;
  stepName: string;
  submittedDate: string;
  status: "complete" | "incomplete" | "overdue" | "not-started";
  statusLabel: string;
  courseRole: "student" | "ta" | "teacher";
}

interface DashboardViewProps {
  defaultRole?: "teacher" | "student" | "ta";
}

export function DashboardView({ defaultRole }: DashboardViewProps) {
  const [userName, setUserName] = useState<string>("User");
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [inProgress, setInProgress] = useState<InProgressAssignment | null>({
    id: 1,
    courseId: 1,
    name: "Assignment 1",
    currentStep: "Step 2",
    progressPercent: 50,
    courseRole: defaultRole || "student",
  });
  const [recentSubmission, setRecentSubmission] = useState<RecentSubmission>({
    id: 1,
    assignmentId: 1,
    courseId: 1,
    assignmentName: "Assignment 1",
    stepName: "Step 2",
    submittedDate: "Sep 13, 2026",
    status: "complete",
    statusLabel: "Complete",
    courseRole: defaultRole || "student",
  });

  useEffect(() => {
    async function loadDashboardData() {
      // 1. Load User Profile
      try {
        const profileRes = await getProfile();
        if (profileRes.success && profileRes.data) {
          const email = profileRes.data.email || "";
          const handle = email.split("@")[0] || "User";
          const formatted =
            handle.charAt(0).toUpperCase() + handle.slice(1);
          setUserName(formatted);
        }
      } catch {}

      // 2. Load Courses
      let loadedCourses: CourseItem[] = [];
      try {
        const coursesRes = await getCourses();
        if (coursesRes.success && coursesRes.data && coursesRes.data.length > 0) {
          loadedCourses = coursesRes.data.map((c) => {
            const rawRole = (c.role ?? "STUDENT").toUpperCase();
            let roleType: "student" | "ta" | "teacher" = "student";
            if (rawRole === "TEACHER") roleType = "teacher";
            else if (rawRole === "TEACHING_ASSISTANT") roleType = "ta";

            const seqText = c.sequence_number
              ? `Sequence ${c.sequence_number}`
              : c.semester && c.year
              ? `${c.semester} ${c.year}`
              : "Sequence 465";

            return {
              id: c.id,
              title: c.title,
              sequence: seqText,
              role: roleType,
            };
          });
          setCourses(loadedCourses);
        } else {
          setCourses([]);
        }
      } catch {
        setCourses([]);
      }

      // 3. Load In-Progress Assignments
      try {
        const assignmentsRes = await getAssignments();
        if (
          assignmentsRes.success &&
          assignmentsRes.data &&
          assignmentsRes.data.length > 0
        ) {
          const firstAssignment = assignmentsRes.data[0];
          const courseId = firstAssignment.course?.id ?? 1;
          const foundCourse = loadedCourses.find((c) => c.id === courseId);
          const courseRole = foundCourse?.role || defaultRole || "student";

          setInProgress({
            id: firstAssignment.id,
            courseId,
            name: firstAssignment.title,
            currentStep: "Step 1",
            progressPercent: 0,
            courseRole,
          });
        } else {
          setInProgress(null);
        }
      } catch {
        setInProgress(null);
      }

      // 4. Load Recent Submissions
      try {
        const submissionsRes = await getSubmissions();
        if (
          submissionsRes.success &&
          submissionsRes.data &&
          submissionsRes.data.length > 0
        ) {
          const latest = submissionsRes.data[0];
          const dateStr = latest.createdAt
            ? new Date(latest.createdAt).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
              })
            : "Sep 13, 2026";

          const isGraded = latest.grade !== undefined && latest.grade !== null;
          const courseRole = defaultRole || "student";

          setRecentSubmission({
            id: latest.id,
            assignmentId: 1,
            courseId: 1,
            assignmentName: "Assignment 1",
            stepName: `Step ${latest.solution?.step ?? 2}`,
            submittedDate: dateStr,
            status: isGraded ? "complete" : "incomplete",
            statusLabel: isGraded ? "Complete" : "Incomplete",
            courseRole,
          });
        }
      } catch {}
    }

    loadDashboardData();
  }, [defaultRole]);

  function getRoleDotClass(role: "student" | "ta" | "teacher") {
    if (role === "teacher") return styles.roleDotTeacher;
    if (role === "ta") return styles.roleDotTa;
    return styles.roleDotStudent;
  }

  function getStatusDotClass(
    status: "complete" | "incomplete" | "overdue" | "not-started"
  ) {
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
          <h2 className={styles.sectionHeading}>Courses</h2>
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
    </div>
  );
}
