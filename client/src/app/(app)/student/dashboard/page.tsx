"use client";

import { useEffect, useState } from "react";
import { getCourses } from "@/lib/api/courses.api";
import { getAssignments } from "@/lib/api/assignments.api";
import { getSubmissions } from "@/lib/api/submissions.api";
import {
  DashboardView,
  createPlaceholderInProgress,
  createPlaceholderRecentSubmission,
  toCourseItem,
  toInProgressAssignment,
  toRecentSubmission,
  type CourseItem,
  type InProgressAssignment,
  type RecentSubmission,
} from "@/app/components/dashboard";
import { useGreetingName } from "@/lib/hooks/useGreetingName";

const ROLE = "student";

export default function StudentDashboardPage() {
  const userName = useGreetingName();
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [inProgress, setInProgress] = useState<InProgressAssignment | null>(
    createPlaceholderInProgress(ROLE)
  );
  const [recentSubmission, setRecentSubmission] = useState<RecentSubmission>(
    createPlaceholderRecentSubmission(ROLE)
  );

  useEffect(() => {
    async function loadStudentDashboardData() {
      // 1. Load Courses
      let loadedCourses: CourseItem[] = [];
      try {
        const coursesRes = await getCourses();
        if (coursesRes.success && coursesRes.data && coursesRes.data.length > 0) {
          loadedCourses = coursesRes.data.map(toCourseItem);
          setCourses(loadedCourses);
        } else {
          setCourses([]);
        }
      } catch {
        setCourses([]);
      }

      // 2. Load In-Progress Assignments
      try {
        const assignmentsRes = await getAssignments();
        if (
          assignmentsRes.success &&
          assignmentsRes.data &&
          assignmentsRes.data.length > 0
        ) {
          setInProgress(
            toInProgressAssignment(assignmentsRes.data[0], loadedCourses, ROLE)
          );
        } else {
          setInProgress(null);
        }
      } catch {
        setInProgress(null);
      }

      // 3. Load Recent Submissions
      try {
        const submissionsRes = await getSubmissions();
        if (
          submissionsRes.success &&
          submissionsRes.data &&
          submissionsRes.data.length > 0
        ) {
          setRecentSubmission(toRecentSubmission(submissionsRes.data[0], ROLE));
        }
      } catch {}
    }

    loadStudentDashboardData();
  }, []);

  return (
    <DashboardView
      userName={userName}
      courses={courses}
      inProgress={inProgress}
      recentSubmission={recentSubmission}
    />
  );
}
