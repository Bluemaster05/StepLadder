"use client";

import { useEffect, useState } from "react";
import { getCourses } from "@/lib/api/courses.api";
import { getAssignments, getMyProgress } from "@/lib/api/assignments.api";
import { getGraderQueueCounts } from "@/lib/api/grader-queue.api";
import {
  StudentDashboardView,
  sortByDueDate,
  toStudentAssignment,
  toStudentCourse,
  toStudentFeedback,
  type StudentAssignment,
  type StudentCourse,
  type StudentFeedback,
} from "@/app/components/dashboard";
import { useGreetingName } from "@/lib/hooks/useGreetingName";
import { useToday } from "@/lib/hooks/useToday";
import { loadErrorMessage, required } from "@/lib/api/required";

async function loadStudentDashboardData() {
  const [coursesRes, assignmentsRes, progressRes] = await Promise.all([
    getCourses(),
    getAssignments(),
    getMyProgress(),
  ]);
  const courseDtos = required(coursesRes);
  const isTa = courseDtos.some((course) => course.role === "TEACHING_ASSISTANT");
  const countsRes = isTa ? await getGraderQueueCounts().catch(() => null) : null;
  const queueSteps = countsRes?.success ? countsRes.data.steps : [];
  const courses = courseDtos.map((course) =>
    toStudentCourse(
      course,
      queueSteps
        .filter((step) => step.courseId === course.id)
        .reduce((sum, step) => sum + step.needsGrading, 0)
    )
  );
  const progress = required(progressRes);
  const progressById = new Map(progress?.items.map((item) => [item.assignmentId, item]));

  // Progress and feedback only exist for courses this account takes as a student
  const entries = required(assignmentsRes).flatMap((assignment) => {
    const course = courses.find((c) => c.id === assignment.course?.id && c.role === "student");
    return course ? [{ assignment, course }] : [];
  });
  const assignments = entries.flatMap(
    ({ assignment, course }) =>
      toStudentAssignment(assignment, course, progressById.get(assignment.id) ?? null) ?? []
  );

  const latest = progress?.latestFeedback ?? null;
  const commented = entries.find(({ assignment }) => assignment.id === latest?.assignmentId);
  const feedback = latest && commented ? toStudentFeedback(latest, commented.assignment, commented.course) : null;

  return { courses, assignments: sortByDueDate(assignments), feedback };
}

export default function StudentDashboardPage() {
  const userName = useGreetingName();
  const today = useToday();
  const [courses, setCourses] = useState<StudentCourse[]>([]);
  const [assignments, setAssignments] = useState<StudentAssignment[]>([]);
  const [feedback, setFeedback] = useState<StudentFeedback | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Changing it loads the page again
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    loadStudentDashboardData()
      .then((data) => {
        if (cancelled) return;
        setCourses(data.courses);
        setAssignments(data.assignments);
        setFeedback(data.feedback);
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
    <StudentDashboardView
      userName={userName}
      today={today}
      loading={loading}
      loadError={loadError}
      onRetry={handleRetry}
      courses={courses}
      assignments={assignments}
      feedback={feedback}
    />
  );
}
