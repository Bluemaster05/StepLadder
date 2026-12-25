'use client';

import { GuardedContent } from '@/app/components/guarded-content';
import { useRequirePlatformAdmin } from '@/lib/hooks/useRequirePlatformAdmin';

// For platform admins only, like the logs: only skeletons show until the role is confirmed

export default function AdminPerformanceLayout({ children }: { children: React.ReactNode }) {
  return <GuardedContent status={useRequirePlatformAdmin()}>{children}</GuardedContent>;
}
