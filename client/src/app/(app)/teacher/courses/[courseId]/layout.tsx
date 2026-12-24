'use client';

import { useCourseRouteGuard } from '@/lib/hooks/useCourseRouteGuard';

export default function TeacherCourseLayout({ children }: { children: React.ReactNode }) {
  return useCourseRouteGuard('teacher') ? children : null;
}
