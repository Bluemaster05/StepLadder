'use client';

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useCourseGrader } from '@/lib/hooks/useCourseGrader';
import { CourseGraderView } from '@/app/components/course-grader';

export default function CourseGraderPage() {
  const params = useParams();
  const router = useRouter();
  const courseId = params?.id ? Number(params.id) : 1;
  const { course, assignments, queue } = useCourseGrader(courseId);
  const role = course?.role?.toUpperCase();

  // Only teachers and TAs can use the course grader
  useEffect(() => {
    if (role === 'STUDENT') router.replace(`/student/courses/${courseId}`);
  }, [role, courseId, router]);

  return (
    <CourseGraderView
      course={course}
      assignments={assignments}
      queue={queue}
      gradingRunsHref={role === 'TEACHING_ASSISTANT' ? '/ta/grading-runs' : '/teacher/grading-runs'}
    />
  );
}
