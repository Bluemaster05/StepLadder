'use client';

import { GuardedContent } from '@/app/components/guarded-content';
import { useRequirePlatformViewer } from '@/lib/hooks/useRequirePlatformAccess';

// For platform admins and viewers, like the logs: only skeletons show until the role is confirmed

export default function AdminPerformanceLayout({ children }: { children: React.ReactNode }) {
  return <GuardedContent status={useRequirePlatformViewer()}>{children}</GuardedContent>;
}
