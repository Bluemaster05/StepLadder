'use client';

import { GuardedContent } from '@/app/components/guarded-content';
import { useCourseRouteGuard } from '@/lib/hooks/useCourseRouteGuard';

export default function TaCourseLayout({ children }: { children: React.ReactNode }) {
  return <GuardedContent status={useCourseRouteGuard('ta')}>{children}</GuardedContent>;
}
