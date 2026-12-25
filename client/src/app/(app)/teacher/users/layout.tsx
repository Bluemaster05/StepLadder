'use client';

import { GuardedContent } from '@/app/components/guarded-content';
import { useRequirePlatformAdmin } from '@/lib/hooks/useRequirePlatformAdmin';

// Managing users is for platform admins only. The proxy turns others away when it can read the
// roles; this covers the rest (e.g. only a refresh token): nothing below shows until it's confirmed

export default function AdminUsersLayout({ children }: { children: React.ReactNode }) {
  return <GuardedContent status={useRequirePlatformAdmin()}>{children}</GuardedContent>;
}
