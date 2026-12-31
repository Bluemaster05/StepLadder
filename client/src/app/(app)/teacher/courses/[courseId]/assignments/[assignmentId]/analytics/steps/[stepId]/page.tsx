'use client';

import { useParams } from 'next/navigation';
import { StepAnalyticsView } from '@/app/components/analytics';
import { useStepAnalytics } from '@/lib/hooks/useAnalytics';
import { useHideFerpa } from '@/lib/hooks/useHideFerpa';

export default function StepAnalyticsPage() {
  const params = useParams();
  const courseHref = `/teacher/courses/${Number(params?.courseId)}`;
  const analyticsHref = `${courseHref}/assignments/${Number(params?.assignmentId)}/analytics`;
  const analytics = useStepAnalytics(Number(params?.stepId));
  const ferpa = useHideFerpa();

  return (
    <StepAnalyticsView
      {...analytics}
      {...ferpa}
      assignmentHref={`${analyticsHref}?tab=steps`}
      stepHref={(stepId) => `${analyticsHref}/steps/${stepId}`}
      studentHref={(studentId) => `${courseHref}/students/${studentId}/grades`}
    />
  );
}
