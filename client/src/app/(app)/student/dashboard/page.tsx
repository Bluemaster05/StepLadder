"use client";

import { useEffect, useState } from "react";
import { getCourses } from "@/lib/api/courses.api";
import { getAssignments } from "@/lib/api/assignments.api";
import { getStepProgress } from "@/lib/api/steps.api";
import {
  StudentDashboardView,
  findLatestFeedback,
  sortByDueDate,
  toStudentAssignment,
  toStudentCourse,
  type StudentAssignment,
  type StudentCourse,
  type StudentFeedback,
} from "@/app/components/dashboard";
import { useGreetingName } from "@/lib/hooks/useGreetingName";
import { useToday } from "@/lib/hooks/useToday";

async function loadStepProgress(assignmentId: number) {
  try {
    const res = await getStepProgress(assignmentId);
    return res.success ? res.data : null;
  } catch {
    return null;
  }
}

async function loadStudentDashboardData() {
  const coursesRes = await getCourses();
  const courses = coursesRes.success && coursesRes.data ? coursesRes.data.map(toStudentCourse) : [];

  // Progress and feedback only exist for courses this account takes as a student
  const assignmentsRes = await getAssignments();
  const entries = await Promise.all(
    (assignmentsRes.success && assignmentsRes.data ? assignmentsRes.data : []).flatMap((assignment) => {
      const course = courses.find((c) => c.id === assignment.course?.id && c.role === "student");
      if (!course) return [];
      return [loadStepProgress(assignment.id).then((progress) => ({ assignment, course, progress }))];
    })
  );

  const assignments = entries.flatMap(({ assignment, course, progress }) => {
    const item = toStudentAssignment(assignment, course, progress);
    return item ? [item] : [];
  });

  return { courses, assignments: sortByDueDate(assignments), feedback: findLatestFeedback(entries) };
}

export default function StudentDashboardPage() {
  const userName = useGreetingName();
  const today = useToday();
  const [courses, setCourses] = useState<StudentCourse[]>([]);
  const [assignments, setAssignments] = useState<StudentAssignment[]>([]);
  const [feedback, setFeedback] = useState<StudentFeedback | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    loadStudentDashboardData()
      .then((data) => {
        if (cancelled) return;
        setCourses(data.courses);
        setAssignments(data.assignments);
        setFeedback(data.feedback);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <StudentDashboardView
      userName={userName}
      today={today}
      loading={loading}
      courses={courses}
      assignments={assignments}
      feedback={feedback}
    />
  );
}
