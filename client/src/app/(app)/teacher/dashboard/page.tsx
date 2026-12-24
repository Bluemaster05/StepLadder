"use client";

import { useEffect, useState } from "react";
import { getCourseMembers, getCourses } from "@/lib/api/courses.api";
import { getAssignments, getAssignmentStudentBreakdown } from "@/lib/api/assignments.api";
import { getGraderQueueCounts } from "@/lib/api/grader-queue.api";
import { getGradingRunsSummary, listGradingRunGroups } from "@/lib/api/grading-runs.api";
import { listGraderConfigs } from "@/lib/api/grader-configs.api";
import { getProfile } from "@/lib/api/auth.api";
import type { ApiResponse } from "@/lib/api/types/ApiResponse.type";
import {
  DAY_MS,
  TEACHER_UPCOMING_LIMIT,
  TeacherDashboardView,
  sortByDueDate,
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

const GRADING_RUN_ROWS = 3;
const GRADE_CONFIG_ROWS = 3;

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

  const [coursesRes, assignmentsRes, profile] = await Promise.all([
    getCourses(),
    getAssignments(),
    attempt(getProfile),
  ]);
  const courses = required(coursesRes);
  const allAssignments = required(assignmentsRes);
  const published = allAssignments.filter((assignment) => assignment.visableToStudents);

  const upcoming = sortByDueDate(
    published.flatMap((assignment) => {
      const dueDate = assignment.due_date ?? null;
      if (dueDate && startOfDay(new Date(dueDate)) < todayStart) return [];
      return [{ assignment, dueDate }];
    })
  );

  const [rosters, gradingCounts, breakdowns, runGroups, summary, configs] = await Promise.all([
    Promise.all(courses.map((course) => attempt(() => getCourseMembers(course.id)))),
    attempt(() => getGraderQueueCounts()),
    Promise.all(
      upcoming
        .slice(0, TEACHER_UPCOMING_LIMIT)
        .map(({ assignment }) => attempt(() => getAssignmentStudentBreakdown(assignment.id)))
    ),
    attempt(() => listGradingRunGroups({ by: "assignment", limit: GRADING_RUN_ROWS, mine: true })),
    attempt(() =>
      getGradingRunsSummary({ from: new Date(now.getTime() - 7 * DAY_MS).toISOString(), mine: true })
    ),
    attempt(listGraderConfigs),
  ]);

  const publishedIds = new Set(published.map((assignment) => assignment.id));
  const needsGrading =
    gradingCounts?.steps
      .filter((step) => publishedIds.has(step.assignmentId))
      .reduce((sum, step) => sum + step.needsGrading, 0) ?? null;
  const studentCounts = rosters.map((members) =>
    members ? members.filter((member) => member.role === "STUDENT").length : null
  );

  return {
    courses: courses.map((course, index) =>
      toTeacherCourse(
        course,
        studentCounts[index],
        published.filter((assignment) => assignment.course?.id === course.id).length
      )
    ),
    upcoming: upcoming.map(({ assignment, dueDate }, index) => {
      const students = breakdowns[index]?.filter((row) => (row.student.role ?? "STUDENT") === "STUDENT");
      return {
        id: assignment.id,
        title: assignment.title,
        courseId: assignment.course?.id ?? 0,
        courseTitle: assignment.course?.title ?? "Course",
        dueDate,
        completed: students ? students.filter((row) => row.isComplete).length : null,
        totalStudents: students ? students.length : null,
      };
    }),
    deadlines: published.flatMap(({ id, title, course, due_date }) =>
      due_date
        ? [
            {
              id,
              title,
              courseTitle: course?.title ?? "Course",
              dueDate: due_date,
              href: `/teacher/courses/${course?.id ?? 0}/assignments/${id}`,
            },
          ]
        : []
    ),
    gradingRuns: (runGroups ?? []).map((group) => toGradingRunGroup(group, now)),
    configs: [...(configs ?? [])]
      .sort((a, b) => b.usageCount - a.usageCount)
      .slice(0, GRADE_CONFIG_ROWS)
      .map(toGradeConfigSummary),
    configCount: configs ? configs.length : null,
    platformHref: profile?.roles.includes("PLATFORM_ADMIN") ? "/admin/dashboard" : null,
    graderHref: courses.length > 0 ? "/teacher/grader" : null,
    stats: {
      students: studentCounts.some((count) => count === null)
        ? null
        : studentCounts.reduce<number>((sum, count) => sum + (count ?? 0), 0),
      needsGrading,
      activeAssignments: published.length,
      deadlinesToday: published.filter(
        (assignment) => assignment.due_date && startOfDay(new Date(assignment.due_date)) === todayStart
      ).length,
      runs: summary ? summary.counts.total : null,
      running: summary ? summary.counts.running + summary.counts.queued : 0,
      failed: summary ? summary.counts.error : 0,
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
