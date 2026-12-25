'use client';

import { useParams } from 'next/navigation';
import { StepAnalyticsView } from '@/app/components/analytics';
import { useStepAnalytics } from '@/lib/hooks/useAnalytics';

export default function StepAnalyticsPage() {
  const params = useParams();
  const courseHref = `/teacher/courses/${Number(params?.courseId)}`;
  const analyticsHref = `${courseHref}/assignments/${Number(params?.assignmentId)}/analytics`;
  const analytics = useStepAnalytics(Number(params?.stepId));

  return (
    <StepAnalyticsView
      {...analytics}
      assignmentHref={`${analyticsHref}?tab=steps`}
      stepHref={(stepId) => `${analyticsHref}/steps/${stepId}`}
      studentHref={(studentId) => `${courseHref}/students/${studentId}/grades`}
    />
  );
}
