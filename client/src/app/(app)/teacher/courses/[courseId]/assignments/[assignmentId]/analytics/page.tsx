'use client';

import { Suspense } from 'react';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import { AssignmentAnalyticsView, type AssignmentAnalyticsTab } from '@/app/components/analytics';
import { useAssignmentAnalytics } from '@/lib/hooks/useAnalytics';
import { useHideFerpa } from '@/lib/hooks/useHideFerpa';

const TABS: readonly AssignmentAnalyticsTab[] = ['overview', 'steps', 'time', 'students'];

function AssignmentAnalyticsPageContent() {
  const params = useParams();
  const router = useRouter();
  const pathname = usePathname();
  const courseId = Number(params?.courseId);
  const assignmentId = Number(params?.assignmentId);
  // In the URL, so coming back from a step returns to the same tab
  const requested = useSearchParams().get('tab');
  const tab = TABS.find((t) => t === requested) ?? 'overview';
  const analytics = useAssignmentAnalytics(assignmentId, tab === 'students');
  const ferpa = useHideFerpa();

  return (
    <AssignmentAnalyticsView
      {...analytics}
      {...ferpa}
      tab={tab}
      onTabChange={(next) =>
        router.replace(next === 'overview' ? pathname : `${pathname}?tab=${next}`, { scroll: false })
      }
      stepHref={(stepId) => `${pathname}/steps/${stepId}`}
      studentHref={(studentId) => `/teacher/courses/${courseId}/students/${studentId}/grades`}
    />
  );
}

export default function AssignmentAnalyticsPage() {
  return (
    <Suspense fallback={null}>
      <AssignmentAnalyticsPageContent />
    </Suspense>
  );
}
