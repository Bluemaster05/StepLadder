'use client';

import { useEffect, useState } from 'react';
import { getAssignments } from '@/lib/api/assignments.api';
import { getCourses, type CourseResponseDto } from '@/lib/api/courses.api';
import { courseOptionLabel, toShellCourse } from '@/app/components/app-shell/types';
import type { GraderFilterOption } from '@/app/components/assignment-grader/types';
import { useGraderQueue } from './useGraderQueue';

function isStaffCourse(course: CourseResponseDto): boolean {
  const role = (course.role ?? 'TEACHER').toUpperCase();
  return role === 'TEACHER' || role === 'TEACHING_ASSISTANT';
}

/** One grader for every course the user teaches or TAs. */
export function useAllCoursesGrader() {
  const [courseCount, setCourseCount] = useState<number | null>(null);
  // Labeled "Course · Assignment", since names repeat across courses
  const [assignments, setAssignments] = useState<GraderFilterOption[]>([]);
  const [headerLoading, setHeaderLoading] = useState(true);
  const queue = useGraderQueue({});

  useEffect(() => {
    let cancelled = false;
    Promise.all([getCourses(), getAssignments()])
      .then(([coursesRes, assignmentsRes]) => {
        if (cancelled || !coursesRes.success) return;
        const courses = coursesRes.data.filter(isStaffCourse).map(toShellCourse);
        const titles = new Map(courses.map((course) => [course.id, courseOptionLabel(course, courses)]));
        setCourseCount(titles.size);
        setAssignments(
          (assignmentsRes.success ? assignmentsRes.data : [])
            .flatMap(({ id, title, course }) => {
              const courseTitle = titles.get(course?.id);
              return courseTitle === undefined ? [] : [{ id, title: `${courseTitle} · ${title}` }];
            })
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

  return { courseCount, assignments, headerLoading, queue };
}
