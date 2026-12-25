'use client';

import { useEffect, useState } from 'react';
import { getAssignments, type AssignmentResponseDto } from '@/lib/api/assignments.api';
import { getCourseById, type CourseResponseDto } from '@/lib/api/courses.api';
import { useGraderQueue } from './useGraderQueue';
import { isRefused } from '@/lib/api/errorMessage';

/** One course's grader, across its assignments. */
export function useCourseGrader(courseId: number) {
  const [course, setCourse] = useState<CourseResponseDto | null>(null);
  const [assignments, setAssignments] = useState<AssignmentResponseDto[]>([]);
  const [headerLoading, setHeaderLoading] = useState(true);
  const queue = useGraderQueue({ courseId });
  // The API won't show this course to the user, or there is no such course
  const [isMissing, setIsMissing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getCourseById(courseId), getAssignments(courseId)])
      .then(([courseRes, assignmentsRes]) => {
        if (cancelled) return;
        if (courseRes.success) setCourse(courseRes.data);
        else setIsMissing(isRefused(courseRes.error.code));
        if (assignmentsRes.success) {
          setAssignments([...assignmentsRes.data].sort((a, b) => a.title.localeCompare(b.title)));
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setHeaderLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [courseId]);

  return { course, isMissing, assignments, headerLoading, queue };
}
