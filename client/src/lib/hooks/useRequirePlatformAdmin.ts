'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getProfile } from '@/lib/api/auth.api';

/**
 * For pages only platform admins may open. Resolves to true once the signed-in user is
 * confirmed as one; anyone else is sent to the not-found page, the same place the proxy
 * sends routes a user can't use. The API checks the role too, so this is about not
 * showing the page, not about protecting the data.
 */
export function useRequirePlatformAdmin(): boolean {
  const router = useRouter();
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getProfile()
      .then((res) => {
        if (cancelled) return;
        if (res.success && res.data?.roles.includes('PLATFORM_ADMIN')) {
          setAllowed(true);
        } else {
          router.replace('/not-found');
        }
      })
      .catch(() => {
        if (!cancelled) router.replace('/not-found');
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  return allowed;
}
