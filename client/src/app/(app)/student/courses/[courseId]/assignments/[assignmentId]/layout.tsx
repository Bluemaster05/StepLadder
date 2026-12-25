'use client';

import { GuardedContent } from '@/app/components/guarded-content';
import { useAssignmentRouteGuard } from '@/lib/hooks/useCourseRouteGuard';

export default function StudentAssignmentLayout({ children }: { children: React.ReactNode }) {
  return <GuardedContent status={useAssignmentRouteGuard()}>{children}</GuardedContent>;
}
