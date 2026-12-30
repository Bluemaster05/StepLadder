'use client';

import { useEffect, useState } from 'react';
import { getProfile } from '@/lib/api/auth.api';

/** The signed-in user's account roles, or null until they load. */
export function useAccountRoles(): readonly string[] | null {
  const [roles, setRoles] = useState<readonly string[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    getProfile()
      .then((res) => {
        if (!cancelled && res.success && res.data) setRoles(res.data.roles);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return roles;
}

/**
 * On the monitoring pages: whether the user may also change things there. Platform viewers only
 * read them. True until the roles load, so an admin's page doesn't shift; the API checks anyway.
 */
export function useCanManagePlatform(): boolean {
  const roles = useAccountRoles();
  return roles === null || roles.includes('PLATFORM_ADMIN');
}
