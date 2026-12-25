'use client';

import { useEffect, useState } from 'react';
import { getAssignmentById, type AssignmentResponseDto } from '@/lib/api/assignments.api';
import { getCourseById, type CourseResponseDto } from '@/lib/api/courses.api';
import { getSteps, type StepResponseDto } from '@/lib/api/steps.api';
import { useGraderQueue } from './useGraderQueue';

const NO_STEPS: StepResponseDto[] = [];

/** One assignment's grader, for its teacher and TAs. */
export function useAssignmentGrader(courseId: number, assignmentId: number) {
  const [course, setCourse] = useState<CourseResponseDto | null>(null);
  const [assignment, setAssignment] = useState<AssignmentResponseDto | null>(null);
  const [steps, setSteps] = useState<StepResponseDto[]>(NO_STEPS);
  const [headerLoading, setHeaderLoading] = useState(true);
  const queue = useGraderQueue({ assignmentId }, steps);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getCourseById(courseId), getAssignmentById(assignmentId), getSteps(assignmentId)])
      .then(([courseRes, assignmentRes, stepsRes]) => {
        if (cancelled) return;
        if (courseRes.success) setCourse(courseRes.data);
        if (assignmentRes.success) setAssignment(assignmentRes.data);
        if (stepsRes.success) setSteps(stepsRes.data);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setHeaderLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [courseId, assignmentId]);

  return { course, assignment, steps, headerLoading, queue };
}
