'use client';

import { GuardedContent } from '@/app/components/guarded-content';
import { useRequirePlatformAdmin } from '@/lib/hooks/useRequirePlatformAccess';

// The admin dashboard is for platform admins only. The proxy turns others away when it can read
// the roles; this covers the rest (e.g. only a refresh token): only skeletons show until it's confirmed

export default function AdminDashboardLayout({ children }: { children: React.ReactNode }) {
  return <GuardedContent status={useRequirePlatformAdmin()}>{children}</GuardedContent>;
}
