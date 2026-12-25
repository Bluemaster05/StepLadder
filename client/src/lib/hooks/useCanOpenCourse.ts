'use client';

import { useEffect, useState } from 'react';
import { getCourseById, getCourses } from '@/lib/api/courses.api';

/**
 * Whether the user has the course's own pages. Platform admins can open any grading run, but
 * not the pages of a course they don't teach. False until it's known.
 */
export function useCanOpenCourse(courseId: number | null): boolean {
  const [openCourseId, setOpenCourseId] = useState<number | null>(null);

  useEffect(() => {
    if (courseId === null) return;
    let cancelled = false;
    getCourses()
      .then(async (listed) => {
        const isListed = listed.success && listed.data.some((course) => course.id === courseId);
        // Archived courses aren't in the list
        const canOpen = isListed || (await getCourseById(courseId)).success;
        if (!cancelled && canOpen) setOpenCourseId(courseId);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [courseId]);

  return courseId !== null && openCourseId === courseId;
}
