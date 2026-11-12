"use client";

import { useEffect, useState } from "react";
import { getCourseMembers, getCourses } from "@/lib/api/courses.api";
import { getAssignments, getAssignmentStudentBreakdown } from "@/lib/api/assignments.api";
import { getSteps } from "@/lib/api/steps.api";
import { getSubmissions } from "@/lib/api/submissions.api";
import { getGradingRunsSummary, listGradingRuns } from "@/lib/api/grading-runs.api";
import { listGraderConfigs } from "@/lib/api/grader-configs.api";
import { getProfile } from "@/lib/api/auth.api";
import type { ApiResponse } from "@/lib/api/types/ApiResponse.type";
import { calculateCourseNeedsGradingCount } from "@/app/components/course/types";
import { memberIdSet } from "@/app/components/assignment-grader/types";
import type { AssignmentResponseDto } from "@/lib/api/assignments.api";
import type { CourseResponseDto, MembershipResponseDto } from "@/lib/api/courses.api";
import {
  DAY_MS,
  TEACHER_UPCOMING_LIMIT,
  TeacherDashboardView,
  sortByDueDate,
  startOfDay,
  toGradeConfigSummary,
  toGradingRunGroups,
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

const GRADING_RUN_LIMIT = 100;
const GRADING_RUN_ROWS = 3;
const GRADE_CONFIG_ROWS = 3;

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

/** Needs-grading submissions across the teacher's courses, counting only each course's current members. */
async function loadNeedsGrading(
  assignments: AssignmentResponseDto[],
  courses: CourseResponseDto[],
  rostersPromise: Promise<(MembershipResponseDto[] | null)[]>
): Promise<number | null> {
  const [submissions, stepLists, rosters] = await Promise.all([
    attempt(getSubmissions),
    Promise.all(assignments.map((assignment) => attempt(() => getSteps(assignment.id)))),
    rostersPromise,
  ]);
  if (!submissions || stepLists.some((steps) => steps === null)) return null;
  const counts = courses.map((course, index) => {
    const stepIds = new Set(
      assignments.flatMap((assignment, i) =>
        assignment.course?.id === course.id ? (stepLists[i] ?? []).map((step) => step.id) : []
      )
    );
    return calculateCourseNeedsGradingCount(submissions, stepIds, memberIdSet(rosters[index], course.teacher_id));
  });
  return counts.reduce((sum, count) => sum + count, 0);
}

async function loadTeacherDashboardData(): Promise<TeacherDashboardData> {
  const now = new Date();
  const todayStart = startOfDay(now);

  const [courses, allAssignments, profile] = await Promise.all([
    attempt(getCourses).then((data) => data ?? []),
    attempt(() => getAssignments()).then((data) => data ?? []),
    attempt(getProfile),
  ]);
  const published = allAssignments.filter((assignment) => assignment.visableToStudents);

  const upcoming = sortByDueDate(
    published.flatMap((assignment) => {
      const dueDate = assignment.due_date ?? null;
      if (dueDate && startOfDay(new Date(dueDate)) < todayStart) return [];
      return [{ assignment, dueDate }];
    })
  );

  const rostersPromise = Promise.all(courses.map((course) => attempt(() => getCourseMembers(course.id))));
  const [rosters, needsGrading, breakdowns, runs, summary, configs] = await Promise.all([
    rostersPromise,
    loadNeedsGrading(published, courses, rostersPromise),
    Promise.all(
      upcoming
        .slice(0, TEACHER_UPCOMING_LIMIT)
        .map(({ assignment }) => attempt(() => getAssignmentStudentBreakdown(assignment.id)))
    ),
    attempt(() => listGradingRuns({ limit: GRADING_RUN_LIMIT })),
    attempt(() => getGradingRunsSummary({ from: new Date(now.getTime() - 7 * DAY_MS).toISOString() })),
    attempt(listGraderConfigs),
  ]);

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
        submitted: students ? students.filter((row) => row.isComplete).length : null,
        totalStudents: students ? students.length : null,
      };
    }),
    deadlines: published.flatMap((assignment) => (assignment.due_date ? [assignment.due_date] : [])),
    gradingRuns: toGradingRunGroups(runs?.items ?? [], now).slice(0, GRADING_RUN_ROWS),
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
