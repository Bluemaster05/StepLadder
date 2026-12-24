'use client';

import { useAssignmentRouteGuard } from '@/lib/hooks/useCourseRouteGuard';

export default function StudentAssignmentLayout({ children }: { children: React.ReactNode }) {
  return useAssignmentRouteGuard() ? children : null;
}
