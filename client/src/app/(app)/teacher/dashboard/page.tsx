"use client";

import { useEffect, useState } from "react";
import { getCourses } from "@/lib/api/courses.api";
import { getTeacherDashboard } from "@/lib/api/teacher-overview.api";
import { getProfile } from "@/lib/api/auth.api";
import type { ApiResponse } from "@/lib/api/types/ApiResponse.type";
import {
  TeacherDashboardView,
  startOfDay,
  toGradeConfigSummary,
  toGradingRunGroup,
  toTeacherCourse,
  type CalendarDeadline,
  type GradeConfigSummary,
  type GradingRunGroup,
  type TeacherAssignment,
  type TeacherCourse,
  type TeacherDashboardStats,
} from "@/app/components/dashboard";
import { useGreetingName } from "@/lib/hooks/useGreetingName";
import { useToday } from "@/lib/hooks/useToday";
import { CreateCourseModalContainer } from "./CreateCourseModalContainer";
import { loadErrorMessage, required } from "@/lib/api/required";

interface TeacherDashboardData {
  courses: TeacherCourse[];
  upcoming: TeacherAssignment[];
  deadlines: CalendarDeadline[];
  gradingRuns: GradingRunGroup[];
  configs: GradeConfigSummary[];
  configCount: number | null;
  stats: TeacherDashboardStats;
  /** Teachers who are also platform admins get a link to the admin dashboard */
  platformHref: string | null;
  /** The grader for every course */
  graderHref: string | null;
}

const EMPTY_DATA: TeacherDashboardData = {
  courses: [],
  upcoming: [],
  deadlines: [],
  gradingRuns: [],
  configs: [],
  configCount: null,
  platformHref: null,
  graderHref: null,
  stats: {
    students: null,
    needsGrading: null,
    activeAssignments: 0,
    deadlinesToday: 0,
    runs: null,
    running: 0,
    failed: 0,
  },
};

/** Runs one request; a failure leaves just that part of the page empty. */
async function attempt<T>(load: () => Promise<ApiResponse<T>>): Promise<T | null> {
  try {
    const res = await load();
    return res.success ? res.data : null;
  } catch {
    return null;
  }
}

async function loadTeacherDashboardData(): Promise<TeacherDashboardData> {
  const now = new Date();
  const todayStart = startOfDay(now);

  const [coursesRes, overviewRes, profile] = await Promise.all([
    getCourses(),
    getTeacherDashboard(new Date(todayStart)),
    attempt(getProfile),
  ]);
  const courses = required(coursesRes);
  const overview = required(overviewRes);
  const published = overview.assignments;
  const studentsByCourse = new Map(overview.courses.map((course) => [course.courseId, course.studentCount]));
  const completedByAssignment = new Map(
    overview.completion.map((row) => [row.assignmentId, row.completedCount])
  );

  return {
    courses: courses.map((course) =>
      toTeacherCourse(
        course,
        studentsByCourse.get(course.id) ?? 0,
        published.filter((assignment) => assignment.courseId === course.id).length
      )
    ),
    // Already in order of due date
    upcoming: published
      .filter(({ dueDate }) => !dueDate || new Date(dueDate).getTime() >= todayStart)
      .map(({ id, title, courseId, courseTitle, dueDate }) => {
        const completed = completedByAssignment.get(id) ?? null;
        return {
          id,
          title,
          courseId,
          courseTitle,
          dueDate,
          completed,
          totalStudents: completed === null ? null : (studentsByCourse.get(courseId) ?? 0),
        };
      }),
    deadlines: published.flatMap(({ id, title, courseId, courseTitle, dueDate }) =>
      dueDate
        ? [{ id, title, courseTitle, dueDate, href: `/teacher/courses/${courseId}/assignments/${id}` }]
        : []
    ),
    gradingRuns: overview.runGroups.map((group) => toGradingRunGroup(group, now)),
    configs: overview.graderConfigs.map(toGradeConfigSummary),
    configCount: overview.graderConfigCount,
    platformHref: profile?.roles.includes("PLATFORM_ADMIN") ? "/admin/dashboard" : null,
    graderHref: courses.length > 0 ? "/teacher/grader" : null,
    stats: {
      students: overview.courses.reduce((sum, course) => sum + course.studentCount, 0),
      needsGrading: overview.needsGrading,
      activeAssignments: published.length,
      deadlinesToday: published.filter(({ dueDate }) => dueDate && startOfDay(new Date(dueDate)) === todayStart)
        .length,
      runs: overview.runCounts.total,
      running: overview.runCounts.running + overview.runCounts.queued,
      failed: overview.runCounts.error,
    },
  };
}

export default function TeacherDashboardPage() {
  const userName = useGreetingName();
  const today = useToday();
  const [data, setData] = useState<TeacherDashboardData>(EMPTY_DATA);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    loadTeacherDashboardData()
      .then((loaded) => {
        if (cancelled) return;
        setData(loaded);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(loadErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const handleRetry = () => {
    setLoading(true);
    setLoadError(null);
    setReloadKey((key) => key + 1);
  };

  return (
    <TeacherDashboardView
      userName={userName}
      today={today}
      loading={loading}
      loadError={loadError}
      onRetry={handleRetry}
      {...data}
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
