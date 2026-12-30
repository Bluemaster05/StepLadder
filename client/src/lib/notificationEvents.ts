const NOTIFICATIONS_READ_EVENT = 'notifications-read';

/** What was marked as read: one notification's id, or 'all'. */
export type ReadNotifications = number | 'all';

/** Tells the bell and the notifications page, which each keep their own copy. */
export function announceNotificationsRead(read: ReadNotifications): void {
  window.dispatchEvent(new CustomEvent<ReadNotifications>(NOTIFICATIONS_READ_EVENT, { detail: read }));
}

/** Returns how to stop listening. */
export function onNotificationsRead(listener: (read: ReadNotifications) => void): () => void {
  const handle = (e: Event) => {
    if (e instanceof CustomEvent) listener(e.detail as ReadNotifications);
  };
  window.addEventListener(NOTIFICATIONS_READ_EVENT, handle);
  return () => window.removeEventListener(NOTIFICATIONS_READ_EVENT, handle);
}
