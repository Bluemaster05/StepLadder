'use client';

import { useCourseRouteGuard } from '@/lib/hooks/useCourseRouteGuard';

export default function StudentCourseLayout({ children }: { children: React.ReactNode }) {
  return useCourseRouteGuard('student') ? children : null;
}
