"use client";

import { useState } from "react";
import { NotificationBell, NotificationPanel } from "@/app/components/notifications";
import { useNotificationList } from "@/lib/hooks/useNotificationList";
import { useNotificationPopup } from "@/lib/hooks/useNotificationPopup";
import { useUnreadNotificationCount } from "@/lib/hooks/useUnreadNotificationCount";

/** How many the panel shows; the notifications page has the rest. */
const PANEL_ITEMS = 8;

/** The bell in the top bar, its panel, and the pop-up when a notification arrives. */
export function NotificationBellContainer() {
  const unreadCount = useUnreadNotificationCount();
  useNotificationPopup();
  const [open, setOpen] = useState(false);

  return (
    <NotificationBell unreadCount={unreadCount} open={open} onOpenChange={setOpen}>
      <NotificationPanelContainer unreadCount={unreadCount} onClose={() => setOpen(false)} />
    </NotificationBell>
  );
}

/** Only there while the panel is open, so each time it opens it loads what is new. */
function NotificationPanelContainer({ unreadCount, onClose }: { unreadCount: number; onClose: () => void }) {
  const { items, loading, error, onRetry, markingAll, onReadAll, onRead } = useNotificationList({
    unreadOnly: false,
    limit: PANEL_ITEMS,
  });

  return (
    <NotificationPanel
      items={items}
      loading={loading}
      error={error}
      onRetry={onRetry}
      unreadCount={unreadCount}
      markingAll={markingAll}
      onReadAll={onReadAll}
      onOpen={(notification) => {
        void onRead(notification);
        if (notification.link) onClose();
      }}
      onClose={onClose}
    />
  );
}
