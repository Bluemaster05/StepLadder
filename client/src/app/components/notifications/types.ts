import type { NotificationDto } from "@/lib/api/notifications.api";

export type { NotificationDto };

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** e.g. "5m ago", then the date once it's a week old */
export function formatNotificationAge(iso: string, now = Date.now()): string {
  const age = now - new Date(iso).getTime();
  if (age < MINUTE_MS) return "Just now";
  if (age < HOUR_MS) return `${Math.floor(age / MINUTE_MS)}m ago`;
  if (age < DAY_MS) return `${Math.floor(age / HOUR_MS)}h ago`;
  if (age < 7 * DAY_MS) return `${Math.floor(age / DAY_MS)}d ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/** e.g. "Due Mon, Jan 4, 11:59 PM", in the reader's time zone */
export function formatNotificationDue(iso: string): string {
  return `Due ${new Date(iso).toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })}`;
}

/** The number on the bell, e.g. "7" or "99+" */
export function formatUnreadCount(count: number): string {
  return count > 99 ? "99+" : String(count);
}
