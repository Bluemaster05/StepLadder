'use client';

import { GuardedContent } from '@/app/components/guarded-content';
import { useRequirePlatformViewer } from '@/lib/hooks/useRequirePlatformAccess';

// Logs are for platform admins and viewers. The proxy turns others away when it can read the role;
// this covers the rest (e.g. only a refresh token): only skeletons show until it's confirmed

export default function AdminLogsLayout({ children }: { children: React.ReactNode }) {
  return <GuardedContent status={useRequirePlatformViewer()}>{children}</GuardedContent>;
}
