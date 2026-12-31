'use client';

import { useEffect, useState } from 'react';
import { getAssignments } from '@/lib/api/assignments.api';
import { getCourses, type CourseResponseDto } from '@/lib/api/courses.api';
import { courseOptionLabel, toShellCourse } from '@/app/components/app-shell/types';
import type { GraderAssignmentOption, GraderFilterOption } from '@/app/components/assignment-grader/types';
import { useGraderQueue } from './useGraderQueue';

function isStaffCourse(course: CourseResponseDto): boolean {
  const role = (course.role ?? 'TEACHER').toUpperCase();
  return role === 'TEACHER' || role === 'TEACHING_ASSISTANT';
}

/** One grader for every course the user teaches or TAs. */
export function useAllCoursesGrader() {
  const [courses, setCourses] = useState<GraderFilterOption[]>([]);
  const [assignments, setAssignments] = useState<GraderAssignmentOption[]>([]);
  const [headerLoading, setHeaderLoading] = useState(true);
  const queue = useGraderQueue({});

  useEffect(() => {
    let cancelled = false;
    Promise.all([getCourses(), getAssignments()])
      .then(([coursesRes, assignmentsRes]) => {
        if (cancelled || !coursesRes.success) return;
        const staffed = coursesRes.data.filter(isStaffCourse).map(toShellCourse);
        const ids = new Set(staffed.map((course) => course.id));
        setCourses(
          staffed
            .map((course) => ({ id: course.id, title: courseOptionLabel(course, staffed) }))
            .sort((a, b) => a.title.localeCompare(b.title))
        );
        setAssignments(
          (assignmentsRes.success ? assignmentsRes.data : [])
            .flatMap(({ id, title, course }) => (ids.has(course?.id) ? [{ id, title, courseId: course.id }] : []))
            .sort((a, b) => a.title.localeCompare(b.title))
        );
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setHeaderLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { courses, assignments, headerLoading, queue };
}
