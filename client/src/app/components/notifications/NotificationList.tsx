import { AppLink } from "@/app/components/app-link";
import { Skeleton, SkeletonRegion, skeletonLineWidth, skeletonOrder, skeletonRows } from "@/app/components/skeleton";
import { formatNotificationAge, formatNotificationDue, type NotificationDto } from "./types";
import styles from "./notifications.module.css";

export interface NotificationListProps {
  items: NotificationDto[];
  /** It was clicked: mark it as read. The link, if it has one, opens by itself */
  onOpen: (notification: NotificationDto) => void;
}

/** Rows of notifications, for the bell's panel and the notifications page. */
export function NotificationList({ items, onOpen }: NotificationListProps) {
  return (
    <ul className={styles.list}>
      {items.map((notification) => (
        <li key={notification.id}>
          {notification.link ? (
            <AppLink
              isRow
              href={notification.link}
              className={styles.item}
              onClick={() => onOpen(notification)}
            >
              <NotificationContent notification={notification} />
            </AppLink>
          ) : (
            <button type="button" className={styles.item} onClick={() => onOpen(notification)}>
              <NotificationContent notification={notification} />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function NotificationContent({ notification }: { notification: NotificationDto }) {
  const { title, body, courseTitle, dueAt, isRead, createdAt } = notification;
  const detail = [dueAt && formatNotificationDue(dueAt), body].filter(Boolean).join(" · ");
  return (
    <>
      <span className={`${styles.dot} ${isRead ? styles.dotRead : ""}`} aria-hidden="true" />
      <span className={styles.itemText}>
        <span className={`${styles.itemTitle} ${isRead ? "" : styles.itemTitleUnread}`}>
          {!isRead && <span className={styles.srOnly}>Unread: </span>}
          {title}
        </span>
        {detail && <span className={styles.itemBody}>{detail}</span>}
        <span className={styles.itemMeta}>
          {courseTitle && <span className={styles.itemCourse}>{courseTitle}</span>}
          <time dateTime={createdAt}>{formatNotificationAge(createdAt)}</time>
        </span>
      </span>
    </>
  );
}

export function NotificationListSkeleton({ rows }: { rows: number }) {
  return (
    <SkeletonRegion label="Loading notifications...">
      <div className={styles.list}>
        {skeletonRows(rows).map((row) => (
          <div key={row} className={styles.item} style={skeletonOrder(row)}>
            <span className={`${styles.dot} ${styles.dotRead}`} />
            <span className={styles.itemText}>
              <span className={styles.itemTitle}>
                <Skeleton width={skeletonLineWidth(row)} />
              </span>
              <span className={styles.itemBody}>
                <Skeleton width={skeletonLineWidth(row + 2)} />
              </span>
              <span className={styles.itemMeta}>
                <Skeleton width="18ch" />
              </span>
            </span>
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}
