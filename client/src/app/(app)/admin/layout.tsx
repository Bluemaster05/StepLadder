'use client';

import { useRequirePlatformAdmin } from '@/lib/hooks/useRequirePlatformAdmin';

// The /admin section is for platform admins only. The proxy turns others away when it can read
// the roles; this covers the rest (e.g. only a refresh token): nothing below mounts until it's confirmed

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const allowed = useRequirePlatformAdmin();
  return allowed ? children : null;
}
