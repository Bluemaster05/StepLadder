'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { AccessStatus } from '@/app/components/guarded-content';
import { getProfile } from '@/lib/api/auth.api';
import { isRefused } from '@/lib/api/errorMessage';
import { canViewPlatform } from '@/lib/routeAccess';

const isPlatformAdmin = (roles: readonly string[]) => roles.includes('PLATFORM_ADMIN');

/** For pages only platform admins may open. */
export function useRequirePlatformAdmin(): AccessStatus {
  return useRequireRoles(isPlatformAdmin);
}

/** For the monitoring pages, which platform viewers may open too. */
export function useRequirePlatformViewer(): AccessStatus {
  return useRequireRoles(canViewPlatform);
}

/**
 * Allowed once the signed-in user's roles are confirmed to pass `isAllowed` (a module function); anyone else is sent to the not-found page, the same place the proxy
 * sends routes a user can't use. The API checks the role too, so this is about not
 * showing the page, not about protecting the data.
 */
function useRequireRoles(isAllowed: (roles: readonly string[]) => boolean): AccessStatus {
  const router = useRouter();
  const [status, setStatus] = useState<AccessStatus>('checking');

  useEffect(() => {
    let cancelled = false;
    getProfile()
      // An outage isn't a "no": the page opens and says what it couldn't load
      .then((res) =>
        res.success ? isAllowed(res.data?.roles ?? []) : !isRefused(res.error.code)
      )
      .catch(() => true)
      .then((allowed) => {
        if (cancelled) return;
        setStatus(allowed ? 'allowed' : 'denied');
        if (!allowed) router.replace('/not-found');
      });
    return () => {
      cancelled = true;
    };
  }, [router, isAllowed]);

  return status;
}
