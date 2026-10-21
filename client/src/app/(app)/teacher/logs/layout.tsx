'use client';

import { useRequirePlatformAdmin } from '@/lib/hooks/useRequirePlatformAdmin';

// Logs are for platform admins only: nothing below mounts (or calls the API) until that's confirmed
export default function AdminLogsLayout({ children }: { children: React.ReactNode }) {
  const allowed = useRequirePlatformAdmin();
  return allowed ? children : null;
}
