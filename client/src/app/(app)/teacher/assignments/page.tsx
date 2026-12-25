"use client";

import { useEffect, useState } from "react";
import { getCourses, type CourseResponseDto } from "@/lib/api/courses.api";
import { getAssignments } from "@/lib/api/assignments.api";
import { getGraderQueueCounts } from "@/lib/api/grader-queue.api";
import type { ApiResponse } from "@/lib/api/types/ApiResponse.type";
import {
  AssignmentsListView,
  type AssignmentListCourse,
  type AssignmentListItem,
  type AssignmentListRole,
} from "@/app/components/assignments-list";
import { isAssignmentClosed, opensAt } from "@/app/components/assignment/types";
import { useToday } from "@/lib/hooks/useToday";
import { loadErrorMessage, required } from "@/lib/api/required";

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
  const [coursesRes, assignmentsRes, counts] = await Promise.all([
    getCourses(),
    getAssignments(),
    attempt(() => getGraderQueueCounts()),
  ]);

  const courses = required(coursesRes).flatMap((course) => {
    const role = staffRole(course);
    return role ? [{ course, role }] : [];
  });
  const courseById = new Map(courses.map((entry) => [entry.course.id, entry]));
  const toGradeByAssignment = new Map<number, number>();
  for (const step of counts?.steps ?? []) {
    toGradeByAssignment.set(
      step.assignmentId,
      (toGradeByAssignment.get(step.assignmentId) ?? 0) + step.needsGrading
    );
  }

  const items: AssignmentListItem[] = required(assignmentsRes).flatMap((assignment) => {
    const entry = courseById.get(assignment.course?.id);
    if (!entry) return [];
    return [
      {
        id: assignment.id,
        title: assignment.title,
        courseId: entry.course.id,
        courseTitle: entry.course.title,
        role: entry.role,
        dueDate: assignment.due_date ?? null,
        published: assignment.visableToStudents ?? false,
        isClosed: isAssignmentClosed(assignment),
        opensAt: opensAt(assignment),
        toGrade: counts ? (toGradeByAssignment.get(assignment.id) ?? 0) : null,
      },
    ];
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
  const [loadError, setLoadError] = useState<string | null>(null);
  // Changing it loads the page again
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    loadAssignments()
      .then((loaded) => {
        if (!cancelled) setData(loaded);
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

  return <AssignmentsListView today={today} loading={loading} loadError={loadError} onRetry={handleRetry} {...data} />;
}
