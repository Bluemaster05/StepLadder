"use client";

import { useEffect, useState } from "react";
import { getProfile } from "@/lib/api/auth.api";
import { getCourses } from "@/lib/api/courses.api";
import { getAssignments } from "@/lib/api/assignments.api";
import { getSubmissions } from "@/lib/api/submissions.api";
import {
  DashboardView,
  DEFAULT_USER_NAME,
  createPlaceholderInProgress,
  createPlaceholderRecentSubmission,
  toCourseItem,
  toInProgressAssignment,
  toRecentSubmission,
  type CourseItem,
  type InProgressAssignment,
  type RecentSubmission,
} from "@/app/components/dashboard";
import { CreateCourseModalContainer } from "./CreateCourseModalContainer";
import { formatFirstName } from "@/lib/userName";

const ROLE = "teacher";

export default function TeacherDashboardPage() {
  const [userName, setUserName] = useState<string>(DEFAULT_USER_NAME);
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [inProgress, setInProgress] = useState<InProgressAssignment | null>(
    createPlaceholderInProgress(ROLE)
  );
  const [recentSubmission, setRecentSubmission] = useState<RecentSubmission>(
    createPlaceholderRecentSubmission(ROLE)
  );
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    async function loadTeacherDashboardData() {
      // 1. Load User Profile
      try {
        const profileRes = await getProfile();
        if (profileRes.success && profileRes.data) {
          setUserName(formatFirstName(profileRes.data));
        }
      } catch {}

      // 2. Load Courses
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

      // 3. Load In-Progress Assignments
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

      // 4. Load Recent Submissions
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

    loadTeacherDashboardData();
  }, [reloadKey]);

  return (
    <DashboardView
      userName={userName}
      courses={courses}
      inProgress={inProgress}
      recentSubmission={recentSubmission}
      onAddCourse={() => setIsCreateModalOpen(true)}
      createCourseModal={
        <CreateCourseModalContainer
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
          onCourseCreated={() => setReloadKey((k) => k + 1)}
        />
      }
    />
  );
}


