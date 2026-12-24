'use client';

import { useEffect, useState } from 'react';
import { getAssignments, type AssignmentResponseDto } from '@/lib/api/assignments.api';
import { getCourseById, type CourseResponseDto } from '@/lib/api/courses.api';
import { useGraderQueue } from './useGraderQueue';

/** One course's grader, across its assignments. */
export function useCourseGrader(courseId: number) {
  const [course, setCourse] = useState<CourseResponseDto | null>(null);
  const [assignments, setAssignments] = useState<AssignmentResponseDto[]>([]);
  const queue = useGraderQueue({ courseId });

  useEffect(() => {
    let cancelled = false;
    Promise.all([getCourseById(courseId), getAssignments(courseId)])
      .then(([courseRes, assignmentsRes]) => {
        if (cancelled) return;
        if (courseRes.success) setCourse(courseRes.data);
        if (assignmentsRes.success) {
          setAssignments([...assignmentsRes.data].sort((a, b) => a.title.localeCompare(b.title)));
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [courseId]);

  return { course, assignments, queue };
}
