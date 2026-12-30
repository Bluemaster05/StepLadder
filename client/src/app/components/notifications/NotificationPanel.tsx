"use client";

import { AppLink } from "@/app/components/app-link";
import { LoadError } from "@/app/components/load-error";
import { useRevealClass } from "@/app/components/skeleton";
import { NotificationList, NotificationListSkeleton } from "./NotificationList";
import type { NotificationDto } from "./types";
import styles from "./notifications.module.css";

export interface NotificationPanelProps {
  /** The newest few; the page has the rest */
  items: NotificationDto[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  unreadCount: number;
  markingAll: boolean;
  onReadAll: () => void;
  onOpen: (notification: NotificationDto) => void;
  onClose: () => void;
}

/** The newest notifications, under the bell. */
export function NotificationPanel({
  items,
  loading,
  error,
  onRetry,
  unreadCount,
  markingAll,
  onReadAll,
  onOpen,
  onClose,
}: NotificationPanelProps) {
  const reveal = useRevealClass(loading);
  return (
    <section className={styles.panel} aria-label="Notifications">
      <div className={styles.panelHeader}>
        <h2 className={styles.panelTitle}>Notifications</h2>
        {unreadCount > 0 && (
          <button type="button" className={styles.textButton} onClick={onReadAll} disabled={markingAll}>
            Mark all as read
          </button>
        )}
      </div>
      <div className={styles.panelBody}>
        {error ? (
          <LoadError bare message={error} onRetry={onRetry} />
        ) : loading ? (
          <NotificationListSkeleton rows={4} />
        ) : items.length === 0 ? (
          <p className={styles.panelEmpty}>No notifications</p>
        ) : (
          <div className={reveal}>
            <NotificationList items={items} onOpen={onOpen} />
          </div>
        )}
      </div>
      <div className={styles.panelFooter}>
        <AppLink href="/notifications" className={styles.textButton} onClick={onClose}>
          See all
        </AppLink>
        <AppLink href="/settings" className={styles.textButton} onClick={onClose}>
          Settings
        </AppLink>
      </div>
    </section>
  );
}
