'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getUserFeedbackStatus } from '@/lib/api/user-feedback.api';
import { isRefused } from '@/lib/api/errorMessage';

/**
 * For the feedback pages, which only exist on servers that turned feedback on
 * (USER_FEEDBACK_ENABLED). Resolves to true once the server says it is; otherwise the
 * visitor is sent to the not-found page.
 */
export function useRequireUserFeedback(): boolean {
  const router = useRouter();
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getUserFeedbackStatus()
      .then((res) => {
        if (cancelled) return;
        // An outage isn't a "no": the page opens and says what it couldn't load
        if (res.success ? res.data.enabled : !isRefused(res.error.code)) {
          setAllowed(true);
        } else {
          router.replace('/not-found');
        }
      })
      .catch(() => {
        if (!cancelled) setAllowed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  return allowed;
}
