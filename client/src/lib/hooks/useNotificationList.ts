'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationDto,
} from '@/lib/api/notifications.api';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import { announceNotificationsRead, onNotificationsRead } from '@/lib/notificationEvents';
import { actionErrors } from '@/lib/notifications';

const actionError = actionErrors('notifications');

interface ListData {
  /** The filter this is for; anything else means a load is in flight */
  unreadOnly: boolean;
  items: NotificationDto[];
  nextBefore: number | null;
  error: string | null;
}

/** The user's notifications, `limit` at a time, and marking them as read. */
export function useNotificationList({ unreadOnly, limit }: { unreadOnly: boolean; limit: number }) {
  const [data, setData] = useState<ListData | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  // Changing it loads the list again
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const fail = (error: string) => setData({ unreadOnly, items: [], nextBefore: null, error });
    listNotifications({ unreadOnly, limit })
      .then((res) => {
        if (cancelled) return;
        if (res.success) setData({ unreadOnly, ...res.data, error: null });
        else fail(res.error.message);
      })
      .catch(() => {
        if (!cancelled) fail(SERVER_UNREACHABLE_MESSAGE);
      });
    return () => {
      cancelled = true;
    };
  }, [unreadOnly, limit, reloadKey]);

  // Also when it was done from the other list. They stay in the Unread list until it's opened again
  useEffect(
    () =>
      onNotificationsRead((read) =>
        setData(
          (prev) =>
            prev && {
              ...prev,
              items: prev.items.map((n) => (read === 'all' || n.id === read ? { ...n, isRead: true } : n)),
            }
        )
      ),
    []
  );

  const onRetry = useCallback(() => {
    setData(null);
    setReloadKey((key) => key + 1);
  }, []);

  const current = data?.unreadOnly === unreadOnly ? data : null;
  const nextBefore = current?.nextBefore ?? null;

  const onLoadMore = useCallback(async () => {
    if (nextBefore === null) return;
    actionError.clear();
    setLoadingMore(true);
    try {
      const res = await listNotifications({ unreadOnly, limit, before: nextBefore });
      if (res.success) {
        setData((prev) =>
          prev?.unreadOnly === unreadOnly && prev.nextBefore === nextBefore
            ? { ...prev, items: [...prev.items, ...res.data.items], nextBefore: res.data.nextBefore }
            : prev
        );
      } else {
        actionError.show(res.error.message);
      }
    } catch {
      actionError.show(SERVER_UNREACHABLE_MESSAGE);
    }
    setLoadingMore(false);
  }, [unreadOnly, limit, nextBefore]);

  const onRead = useCallback(async (notification: NotificationDto) => {
    if (notification.isRead) return;
    actionError.clear();
    try {
      const res = await markNotificationRead(notification.id);
      if (res.success) announceNotificationsRead(notification.id);
      else actionError.show(res.error.message);
    } catch {
      actionError.show(SERVER_UNREACHABLE_MESSAGE);
    }
  }, []);

  const onReadAll = useCallback(async () => {
    actionError.clear();
    setMarkingAll(true);
    try {
      const res = await markAllNotificationsRead();
      if (res.success) announceNotificationsRead('all');
      else actionError.show(res.error.message);
    } catch {
      actionError.show(SERVER_UNREACHABLE_MESSAGE);
    }
    setMarkingAll(false);
  }, []);

  return {
    items: current?.items ?? [],
    loading: current === null,
    error: current?.error ?? null,
    onRetry,
    hasMore: nextBefore !== null,
    loadingMore,
    onLoadMore,
    onRead,
    markingAll,
    onReadAll,
  };
}
