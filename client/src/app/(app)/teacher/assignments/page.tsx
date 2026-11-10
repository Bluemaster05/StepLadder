"use client";

import { useEffect, useState } from "react";
import { getCourseMembers, getCourses, type CourseResponseDto } from "@/lib/api/courses.api";
import { getAssignments } from "@/lib/api/assignments.api";
import { getSteps } from "@/lib/api/steps.api";
import { getSubmissions } from "@/lib/api/submissions.api";
import type { ApiResponse } from "@/lib/api/types/ApiResponse.type";
import { calculateCourseNeedsGradingCount } from "@/app/components/course/types";
import { memberIdSet } from "@/app/components/assignment-grader/types";
import {
  AssignmentsListView,
  type AssignmentListCourse,
  type AssignmentListItem,
  type AssignmentListRole,
} from "@/app/components/assignments-list";
import { useToday } from "@/lib/hooks/useToday";

interface AssignmentsData {
  assignments: AssignmentListItem[];
  courses: AssignmentListCourse[];
}

/** Runs one request; a failure leaves just that part of the page empty. */
async function attempt<T>(load: () => Promise<ApiResponse<T>>): Promise<T | null> {
  try {
    const res = await load();
    return res.success ? res.data : null;
  } catch {
    return null;
  }
}

/** Courses the user teaches or TAs, and the route prefix for each. */
function staffRole(course: CourseResponseDto): AssignmentListRole | null {
  const role = (course.role ?? "TEACHER").toUpperCase();
  if (role === "TEACHER") return "teacher";
  if (role === "TEACHING_ASSISTANT") return "ta";
  return null;
}

function courseLabel(course: CourseResponseDto): string {
  if (course.sequence_number) return `Sequence ${course.sequence_number}`;
  return course.semester && course.year ? `${course.semester} ${course.year}` : "";
}

async function loadAssignments(): Promise<AssignmentsData> {
  const [allCourses, allAssignments, submissions] = await Promise.all([
    attempt(getCourses),
    attempt(() => getAssignments()),
    attempt(getSubmissions),
  ]);

  const courses = (allCourses ?? []).flatMap((course) => {
    const role = staffRole(course);
    return role ? [{ course, role }] : [];
  });
  const courseById = new Map(courses.map((entry) => [entry.course.id, entry]));
  const assignments = (allAssignments ?? []).filter(
    (assignment) => assignment.course?.id !== undefined && courseById.has(assignment.course.id)
  );

  const [stepLists, rosters] = await Promise.all([
    Promise.all(assignments.map((assignment) => attempt(() => getSteps(assignment.id)))),
    Promise.all(courses.map(({ course }) => attempt(() => getCourseMembers(course.id)))),
  ]);
  const authorIdsByCourse = new Map(
    courses.map(({ course }, index) => [course.id, memberIdSet(rosters[index], course.teacher_id)])
  );

  const items: AssignmentListItem[] = assignments.map((assignment, index) => {
    const entry = courseById.get(assignment.course.id)!;
    const steps = stepLists[index];
    return {
      id: assignment.id,
      title: assignment.title,
      courseId: entry.course.id,
      courseTitle: entry.course.title,
      role: entry.role,
      dueDate: assignment.due_date ?? null,
      published: assignment.visableToStudents ?? false,
      toGrade:
        submissions && steps
          ? calculateCourseNeedsGradingCount(
              submissions,
              new Set(steps.map((step) => step.id)),
              authorIdsByCourse.get(entry.course.id) ?? null
            )
          : null,
    };
  });

  return {
    assignments: items,
    courses: courses.map(({ course, role }) => {
      const own = items.filter((item) => item.courseId === course.id);
      return {
        id: course.id,
        title: course.title,
        label: courseLabel(course),
        role,
        assignmentCount: own.length,
        toGrade: own.some((item) => item.toGrade === null)
          ? null
          : own.reduce((sum, item) => sum + (item.toGrade ?? 0), 0),
      };
    }),
  };
}

export default function TeacherAssignmentsPage() {
  const today = useToday();
  const [data, setData] = useState<AssignmentsData>({ assignments: [], courses: [] });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    loadAssignments()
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
  }, []);

  return <AssignmentsListView today={today} loading={loading} {...data} />;
}
