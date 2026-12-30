'use client';

import { useEffect } from 'react';
import { formatNotificationDue } from '@/app/components/notifications/types';
import type { NotificationDto } from '@/lib/api/notifications.api';
import { onNotificationsArrived } from '@/lib/notificationEvents';
import { dismissNotification, notifyArrival } from '@/lib/notifications';
import { readNotification } from './useNotificationList';
import { MAX_ARRIVED } from './useUnreadNotificationCount';

const POPUP_KEY = 'new-notification';

/** Pops up notifications as they arrive: a single one by itself, several as one message. */
export function useNotificationPopup(): void {
  useEffect(() => {
    const stop = onNotificationsArrived((arrived) => {
      if (arrived.length === 1) showOne(arrived[0]);
      else {
        const count = arrived.length < MAX_ARRIVED ? arrived.length : `${MAX_ARRIVED}+`;
        notifyArrival(`${count} new notifications`, {
          key: POPUP_KEY,
          action: { label: 'See all', href: '/notifications' },
        });
      }
    });
    return () => {
      stop();
      dismissNotification(POPUP_KEY);
    };
  }, []);
}

function showOne(notification: NotificationDto): void {
  const { title, body, dueAt, courseTitle, link } = notification;
  const detail = [dueAt && formatNotificationDue(dueAt), body, courseTitle].filter(Boolean).join(' · ');
  notifyArrival(title, {
    key: POPUP_KEY,
    details: detail ? [detail] : [],
    action: {
      label: 'View',
      href: link ?? '/notifications',
      onClick: () => void readNotification(notification),
    },
  });
}
