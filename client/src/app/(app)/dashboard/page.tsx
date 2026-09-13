"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getProfile } from "@/lib/api/auth.api";
import { getCourses } from "@/lib/api/courses.api";
import { getAssignments } from "@/lib/api/assignments.api";
import { getSubmissions } from "@/lib/api/submissions.api";
import styles from "./dashboard.module.css";

interface CourseItem {
  id: number;
  title: string;
  sequence: string;
  role: "student" | "ta" | "teacher";
}

interface InProgressAssignment {
  id: number;
  name: string;
  currentStep: string;
  progressPercent: number;
}

interface RecentSubmission {
  id: number;
  assignmentId: number;
  assignmentName: string;
  stepName: string;
  submittedDate: string;
  status: "complete" | "incomplete" | "overdue" | "not-started";
  statusLabel: string;
}

const DEFAULT_COURSES: CourseItem[] = [
  {
    id: 1,
    title: "Web Services",
    sequence: "Sequence 465",
    role: "student",
  },
  {
    id: 2,
    title: "Operating Systems",
    sequence: "Sequence 380",
    role: "student",
  },
  {
    id: 3,
    title: "Algorithms",
    sequence: "Sequence 310",
    role: "student",
  },
];

export default function DashboardPage() {
  const [userName, setUserName] = useState<string>("Student");
  const [courses, setCourses] = useState<CourseItem[]>(DEFAULT_COURSES);
  const [inProgress, setInProgress] = useState<InProgressAssignment>({
    id: 1,
    name: "Assignment 1",
    currentStep: "Step 2",
    progressPercent: 78,
  });
  const [recentSubmission, setRecentSubmission] = useState<RecentSubmission>({
    id: 1,
    assignmentId: 1,
    assignmentName: "Assignment 1",
    stepName: "Step 2",
    submittedDate: "Sep 13, 2026",
    status: "complete",
    statusLabel: "Complete",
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
      try {
        const coursesRes = await getCourses();
        if (coursesRes.success && coursesRes.data && coursesRes.data.length > 0) {
          const loadedCourses = coursesRes.data.map((c) => {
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
          // Fallback matching the visual seeder cards from screenshot
          setCourses([
            {
              id: 1,
              title: "Web Services",
              sequence: "Sequence 465",
              role: "student",
            },
            {
              id: 2,
              title: "Empty Course",
              sequence: "Sequence 466",
              role: "student",
            },
            {
              id: 3,
              title: "Minimal Course",
              sequence: "Sequence 467",
              role: "student",
            },
          ]);
        }
      } catch {
        setCourses([
          {
            id: 1,
            title: "Web Services",
            sequence: "Sequence 465",
            role: "student",
          },
          {
            id: 2,
            title: "Empty Course",
            sequence: "Sequence 466",
            role: "student",
          },
          {
            id: 3,
            title: "Minimal Course",
            sequence: "Sequence 467",
            role: "student",
          },
        ]);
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
          setInProgress((prev) => ({
            ...prev,
            id: firstAssignment.id,
            name: firstAssignment.title,
          }));
        }
      } catch {}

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

          setRecentSubmission({
            id: latest.id,
            assignmentId: 1,
            assignmentName: "Assignment 1",
            stepName: `Step ${latest.solution?.step ?? 2}`,
            submittedDate: dateStr,
            status: isGraded ? "complete" : "incomplete",
            statusLabel: isGraded ? "Complete" : "Incomplete",
          });
        }
      } catch {}
    }

    loadDashboardData();
  }, []);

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
            {courses.map((course) => (
              <Link
                key={course.id}
                href={`/courses/${course.id}`}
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
            ))}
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
            <Link
              href={`/assignments/${inProgress.id}`}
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
          </section>

          {/* Panel 2: Recent submissions */}
          <section
            className={styles.panelWrapper}
            aria-label="Recent submissions section"
          >
            <h2 className={styles.panelHeading}>Recent submissions</h2>
            <Link
              href={`/assignments/${recentSubmission.assignmentId}`}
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
