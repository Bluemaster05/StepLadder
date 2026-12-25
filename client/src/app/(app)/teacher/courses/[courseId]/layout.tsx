'use client';

import { GuardedContent } from '@/app/components/guarded-content';
import { useCourseRouteGuard } from '@/lib/hooks/useCourseRouteGuard';

export default function TeacherCourseLayout({ children }: { children: React.ReactNode }) {
  return <GuardedContent status={useCourseRouteGuard('teacher')}>{children}</GuardedContent>;
}
