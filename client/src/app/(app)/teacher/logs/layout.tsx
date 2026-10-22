'use client';

import { useRequirePlatformAdmin } from '@/lib/hooks/useRequirePlatformAdmin';

// Logs are for platform admins only. The proxy turns others away when it can read the role;
// this covers the rest (e.g. only a refresh token): nothing below mounts until it's confirmed

export default function AdminLogsLayout({ children }: { children: React.ReactNode }) {
  const allowed = useRequirePlatformAdmin();
  return allowed ? children : null;
}
