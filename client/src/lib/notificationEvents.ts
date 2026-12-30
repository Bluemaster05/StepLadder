import type { NotificationDto } from './api/notifications.api';

const NOTIFICATIONS_READ_EVENT = 'notifications-read';
const NOTIFICATIONS_ARRIVED_EVENT = 'notifications-arrived';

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

/** Tells the lists on screen about new notifications, newest first. */
export function announceNotificationsArrived(arrived: NotificationDto[]): void {
  window.dispatchEvent(new CustomEvent<NotificationDto[]>(NOTIFICATIONS_ARRIVED_EVENT, { detail: arrived }));
}

/** Returns how to stop listening. */
export function onNotificationsArrived(listener: (arrived: NotificationDto[]) => void): () => void {
  const handle = (e: Event) => {
    if (e instanceof CustomEvent) listener(e.detail as NotificationDto[]);
  };
  window.addEventListener(NOTIFICATIONS_ARRIVED_EVENT, handle);
  return () => window.removeEventListener(NOTIFICATIONS_ARRIVED_EVENT, handle);
}
