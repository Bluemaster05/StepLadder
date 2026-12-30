'use client';

import { useEffect, useState } from 'react';
import { getUnreadNotificationCount, listNotifications } from '@/lib/api/notifications.api';
import { announceNotificationsArrived, onNotificationsRead } from '@/lib/notificationEvents';
import { pollWhileVisible } from '@/lib/pollWhileVisible';

const POLL_MS = 20_000;
/** The most new ones to load at once; the API's largest page. */
export const MAX_ARRIVED = 50;

/**
 * How many notifications the user hasn't read, checked every 20 seconds. 0 until it's known.
 * Ones that arrive after the first check are announced with `announceNotificationsArrived`.
 */
export function useUnreadNotificationCount(): number {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let stopped = false;
    // Marked as read while a count was on its way, so that count is too high
    let changes = 0;
    // The newest one that isn't new anymore. What was there at the first check isn't new
    let seenId: number | null = null;

    const announceNew = async (newestId: number) => {
      if (seenId === null || newestId <= seenId) {
        seenId = Math.max(seenId ?? 0, newestId);
        return;
      }
      const since = seenId;
      const res = await listNotifications({ unreadOnly: true, limit: MAX_ARRIVED });
      // After a failure the next check tries again
      if (stopped || !res.success) return;
      seenId = Math.max(newestId, res.data.items[0]?.id ?? 0);
      const arrived = res.data.items.filter((n) => n.id > since);
      if (arrived.length > 0) announceNotificationsArrived(arrived);
    };

    const load = async () => {
      const startedAt = changes;
      try {
        const res = await getUnreadNotificationCount();
        if (stopped || !res.success) return false;
        if (changes === startedAt) setCount(res.data.count);
        await announceNew(res.data.newestId ?? 0);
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
