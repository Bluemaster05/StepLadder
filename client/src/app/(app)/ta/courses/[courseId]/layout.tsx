'use client';

import { useCourseRouteGuard } from '@/lib/hooks/useCourseRouteGuard';

export default function TaCourseLayout({ children }: { children: React.ReactNode }) {
  return useCourseRouteGuard('ta') ? children : null;
}
