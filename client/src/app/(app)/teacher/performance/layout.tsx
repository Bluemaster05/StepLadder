'use client';

import { useRequirePlatformAdmin } from '@/lib/hooks/useRequirePlatformAdmin';

// For platform admins only, like the logs: nothing below mounts until the role is confirmed

export default function AdminPerformanceLayout({ children }: { children: React.ReactNode }) {
  const allowed = useRequirePlatformAdmin();
  return allowed ? children : null;
}
