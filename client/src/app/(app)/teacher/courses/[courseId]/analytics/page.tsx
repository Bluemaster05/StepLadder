'use client';

import { useParams } from 'next/navigation';
import { CourseAnalyticsView } from '@/app/components/analytics';
import { useCourseAnalytics } from '@/lib/hooks/useAnalytics';

export default function CourseAnalyticsPage() {
  const courseId = Number(useParams()?.courseId);
  const analytics = useCourseAnalytics(courseId);

  return (
    <CourseAnalyticsView
      {...analytics}
      assignmentHref={(id) => `/teacher/courses/${courseId}/assignments/${id}/analytics`}
      studentHref={(id) => `/teacher/courses/${courseId}/students/${id}/grades`}
    />
  );
}
