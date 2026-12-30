"use client";

import configStyles from "@/app/components/grader-configs/grader-configs.module.css";
import { LoadError } from "@/app/components/load-error";
import pageWidth from "@/app/components/page-width/page-width.module.css";
import { ShowMore } from "@/app/components/pager";
import { useRevealClass } from "@/app/components/skeleton";
import userStyles from "@/app/components/users/users.module.css";
import { NotificationList, NotificationListSkeleton } from "./NotificationList";
import type { NotificationDto } from "./types";
import styles from "./notifications.module.css";

export interface NotificationsViewProps {
  items: NotificationDto[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  unreadOnly: boolean;
  onUnreadOnlyChange: (unreadOnly: boolean) => void;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  markingAll: boolean;
  onReadAll: () => void;
  onOpen: (notification: NotificationDto) => void;
}

const FILTERS = [
  { unreadOnly: false, label: "All" },
  { unreadOnly: true, label: "Unread" },
];

/** Every notification the user has, newest first. */
export function NotificationsView({
  items,
  loading,
  error,
  onRetry,
  unreadOnly,
  onUnreadOnlyChange,
  hasMore,
  loadingMore,
  onLoadMore,
  markingAll,
  onReadAll,
  onOpen,
}: NotificationsViewProps) {
  const reveal = useRevealClass(loading);
  return (
    <div className={`${configStyles.container} ${pageWidth.narrow}`}>
      <div className={configStyles.titleWrapper}>
        <div className={configStyles.titleRow}>
          <h1 className={configStyles.title}>Notifications</h1>
          <div className={configStyles.titleLine} aria-hidden="true" />
        </div>
      </div>

      <div className={userStyles.toolbar}>
        <div className={userStyles.chips} role="group" aria-label="Filter notifications">
          {FILTERS.map((filter) => (
            <button
              key={filter.label}
              type="button"
              className={`${userStyles.chip} ${unreadOnly === filter.unreadOnly ? userStyles.chipActive : ""}`}
              aria-pressed={unreadOnly === filter.unreadOnly}
              onClick={() => onUnreadOnlyChange(filter.unreadOnly)}
            >
              {filter.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={configStyles.button}
          onClick={onReadAll}
          disabled={markingAll || !items.some((n) => !n.isRead)}
        >
          Mark all as read
        </button>
      </div>

      {error ? (
        <LoadError message={error} onRetry={onRetry} />
      ) : loading ? (
        <div className={styles.card}>
          <NotificationListSkeleton rows={6} />
        </div>
      ) : items.length === 0 ? (
        <div className={configStyles.emptyState}>
          {unreadOnly ? "No unread notifications" : "No notifications"}
        </div>
      ) : (
        <div className={`${styles.card} ${reveal}`}>
          <NotificationList items={items} onOpen={onOpen} />
        </div>
      )}
      {hasMore && (
        <ShowMore onClick={onLoadMore} loading={loadingMore}>
          Load more
        </ShowMore>
      )}
    </div>
  );
}
