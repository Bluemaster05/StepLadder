"use client";

import { useEffect, useState } from "react";
import { getStepById, type StepResponseDto } from "@/lib/api/steps.api";
import { getAssignmentById, type AssignmentResponseDto } from "@/lib/api/assignments.api";
import { getCourseById, type CourseResponseDto } from "@/lib/api/courses.api";
import { useGraderQueue } from "./useGraderQueue";

/** One step's grader, for the course's teacher and TAs. */
export function useStepGrading(courseId: number, assignmentId: number, stepId: number) {
  const [course, setCourse] = useState<CourseResponseDto | null>(null);
  const [assignment, setAssignment] = useState<AssignmentResponseDto | null>(null);
  const [step, setStep] = useState<StepResponseDto | null>(null);
  const [headerLoading, setHeaderLoading] = useState(true);
  const queue = useGraderQueue({ assignmentId, stepId });

  useEffect(() => {
    let cancelled = false;
    Promise.all([getCourseById(courseId), getAssignmentById(assignmentId), getStepById(stepId)])
      .then(([courseRes, assignmentRes, stepRes]) => {
        if (cancelled) return;
        if (courseRes.success) setCourse(courseRes.data);
        if (assignmentRes.success) setAssignment(assignmentRes.data);
        if (stepRes.success) setStep(stepRes.data);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setHeaderLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [courseId, assignmentId, stepId]);

  return { course, assignment, step, headerLoading, queue };
}
