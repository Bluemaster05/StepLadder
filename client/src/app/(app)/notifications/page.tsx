"use client";

import { useState } from "react";
import { NotificationsView } from "@/app/components/notifications";
import { useNotificationList } from "@/lib/hooks/useNotificationList";

const PAGE_SIZE = 20;

/** Every notification the signed-in user has. */
export default function NotificationsPage() {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const { onRead, ...list } = useNotificationList({ unreadOnly, limit: PAGE_SIZE });

  return <NotificationsView {...list} unreadOnly={unreadOnly} onUnreadOnlyChange={setUnreadOnly} onOpen={onRead} />;
}
