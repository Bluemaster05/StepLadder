'use client';

import { useEffect, useState } from 'react';
import { getUnreadNotificationCount } from '@/lib/api/notifications.api';
import { onNotificationsRead } from '@/lib/notificationEvents';
import { pollWhileVisible } from '@/lib/pollWhileVisible';

const POLL_MS = 60_000;

/** How many notifications the user hasn't read, checked every minute. 0 until it's known. */
export function useUnreadNotificationCount(): number {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let stopped = false;
    // Marked as read while a count was on its way, so that count is too high
    let changes = 0;
    const load = async () => {
      const startedAt = changes;
      try {
        const res = await getUnreadNotificationCount();
        if (!stopped && res.success && changes === startedAt) setCount(res.data);
      } catch {
        // The count from before stays; the next check tries again
      }
      return false;
    };
    const stopPolling = pollWhileVisible(load, POLL_MS);
    const stopListening = onNotificationsRead((read) => {
      changes += 1;
      setCount((prev) => (read === 'all' ? 0 : Math.max(0, prev - 1)));
    });
    return () => {
      stopped = true;
      stopPolling();
      stopListening();
    };
  }, []);

  return count;
}
