'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { AccessStatus } from '@/app/components/guarded-content';
import { getProfile } from '@/lib/api/auth.api';
import { isRefused } from '@/lib/api/errorMessage';

/**
 * For pages only platform admins may open. Allowed once the signed-in user is
 * confirmed as one; anyone else is sent to the not-found page, the same place the proxy
 * sends routes a user can't use. The API checks the role too, so this is about not
 * showing the page, not about protecting the data.
 */
export function useRequirePlatformAdmin(): AccessStatus {
  const router = useRouter();
  const [status, setStatus] = useState<AccessStatus>('checking');

  useEffect(() => {
    let cancelled = false;
    getProfile()
      // An outage isn't a "no": the page opens and says what it couldn't load
      .then((res) =>
        res.success ? Boolean(res.data?.roles.includes('PLATFORM_ADMIN')) : !isRefused(res.error.code)
      )
      .catch(() => true)
      .then((isAdmin) => {
        if (cancelled) return;
        setStatus(isAdmin ? 'allowed' : 'denied');
        if (!isAdmin) router.replace('/not-found');
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  return status;
}
