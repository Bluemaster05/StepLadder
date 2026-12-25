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
  type GradeConfigSummary,
  type GradingRunGroup,
  type TeacherAssignment,
  type TeacherCourse,
  type TeacherDashboardStats,
} from "@/app/components/dashboard";
import { useGreetingName } from "@/lib/hooks/useGreetingName";
import { useToday } from "@/lib/hooks/useToday";
import { CreateCourseModalContainer } from "./CreateCourseModalContainer";

interface TeacherDashboardData {
  courses: TeacherCourse[];
  upcoming: TeacherAssignment[];
  deadlines: string[];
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

  const [courseList, overview, profile] = await Promise.all([
    attempt(getCourses),
    attempt(() => getTeacherDashboard(new Date(todayStart))),
    attempt(getProfile),
  ]);
  const courses = courseList ?? [];
  const published = overview?.assignments ?? [];
  const studentsByCourse = new Map(overview?.courses.map((course) => [course.courseId, course.studentCount]));
  const completedByAssignment = new Map(
    overview?.completion.map((row) => [row.assignmentId, row.completedCount])
  );

  return {
    courses: courses.map((course) =>
      toTeacherCourse(
        course,
        overview ? (studentsByCourse.get(course.id) ?? 0) : null,
        published.filter((assignment) => assignment.courseId === course.id).length
      )
    ),
    // Already in order of due date
    upcoming: published
      .filter(({ dueDate }) => !dueDate || new Date(dueDate).getTime() >= todayStart)
      .map(({ id, title, courseId, courseTitle, dueDate }) => {
        const submitted = completedByAssignment.get(id) ?? null;
        return {
          id,
          title,
          courseId,
          courseTitle,
          dueDate,
          submitted,
          totalStudents: submitted === null ? null : (studentsByCourse.get(courseId) ?? 0),
        };
      }),
    deadlines: published.flatMap(({ dueDate }) => (dueDate ? [dueDate] : [])),
    gradingRuns: (overview?.runGroups ?? []).map((group) => toGradingRunGroup(group, now)),
    configs: (overview?.graderConfigs ?? []).map(toGradeConfigSummary),
    configCount: overview?.graderConfigCount ?? null,
    platformHref: profile?.roles.includes("PLATFORM_ADMIN") ? "/admin/dashboard" : null,
    graderHref: courses.length > 0 ? "/teacher/grader" : null,
    stats: {
      students: overview ? overview.courses.reduce((sum, course) => sum + course.studentCount, 0) : null,
      needsGrading: overview?.needsGrading ?? null,
      activeAssignments: published.length,
      deadlinesToday: published.filter(({ dueDate }) => dueDate && startOfDay(new Date(dueDate)) === todayStart)
        .length,
      runs: overview?.runCounts.total ?? null,
      running: overview ? overview.runCounts.running + overview.runCounts.queued : 0,
      failed: overview?.runCounts.error ?? 0,
    },
  };
}

export default function TeacherDashboardPage() {
  const userName = useGreetingName();
  const today = useToday();
  const [data, setData] = useState<TeacherDashboardData>(EMPTY_DATA);
  const [loading, setLoading] = useState(true);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    loadTeacherDashboardData()
      .then((loaded) => {
        if (!cancelled) setData(loaded);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  return (
    <TeacherDashboardView
      userName={userName}
      today={today}
      loading={loading}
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
