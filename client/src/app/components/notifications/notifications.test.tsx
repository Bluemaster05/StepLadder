import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationBellContainer } from "@/app/(app)/NotificationBellContainer";
import NotificationsPage from "@/app/(app)/notifications/page";
import {
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationDto,
} from "@/lib/api/notifications.api";
import { failed, ok } from "@/test/api";
import { renderWithSnackbars } from "@/test/snackbars";
import { formatNotificationAge, formatUnreadCount } from "./types";

vi.mock("@/lib/api/notifications.api");

const notification = (id: number, changes: Partial<NotificationDto> = {}): NotificationDto => ({
  id,
  type: "NEW_ASSIGNMENT",
  title: `Notification ${id}`,
  body: null,
  courseTitle: "Web Services",
  dueAt: null,
  link: null,
  isRead: false,
  createdAt: new Date().toISOString(),
  ...changes,
});
const list = (items: NotificationDto[], nextBefore: number | null = null) => ok<never>({ items, nextBefore });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getUnreadNotificationCount).mockResolvedValue(ok(2));
  vi.mocked(listNotifications).mockResolvedValue(
    list([notification(3), notification(2), notification(1, { isRead: true })])
  );
  vi.mocked(markNotificationRead).mockResolvedValue(ok(undefined));
  vi.mocked(markAllNotificationsRead).mockResolvedValue(ok(undefined));
});

describe("the bell", () => {
  const bell = () => document.querySelector<HTMLButtonElement>("button[aria-expanded]")!;
  const showsUnread = (count: number) =>
    waitFor(() => expect(bell().textContent).toBe(count > 0 ? String(count) : ""));

  it("loads the list only once it is opened, and counts down as they are read", async () => {
    renderWithSnackbars(<NotificationBellContainer />);
    await showsUnread(2);
    expect(listNotifications).not.toHaveBeenCalled();

    fireEvent.click(bell());
    fireEvent.click(await screen.findByRole("button", { name: /Notification 3/ }));
    await showsUnread(1);
    expect(markNotificationRead).toHaveBeenCalledWith(3);

    // Opening one that was read already changes nothing
    fireEvent.click(screen.getByRole("button", { name: /Notification 3/ }));
    fireEvent.click(screen.getByRole("button", { name: /Notification 1/ }));
    expect(markNotificationRead).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
    await showsUnread(0);
  });

  it("closes on Escape and gives the focus back", async () => {
    renderWithSnackbars(<NotificationBellContainer />);
    fireEvent.click(bell());
    await screen.findByText("Notification 3");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByText("Notification 3")).toBeNull();
    expect(document.activeElement).toBe(bell());
  });

  it("keeps the count when marking as read fails, and says so", async () => {
    vi.mocked(markAllNotificationsRead).mockResolvedValue(failed("Server is busy"));
    renderWithSnackbars(<NotificationBellContainer />);
    await showsUnread(2);
    fireEvent.click(bell());
    fireEvent.click(await screen.findByRole("button", { name: "Mark all as read" }));
    await screen.findByText("Server is busy");
    await showsUnread(2);
  });
});

describe("the notifications page", () => {
  it("adds older ones to the list", async () => {
    vi.mocked(listNotifications).mockResolvedValueOnce(list([notification(3)], 3));
    renderWithSnackbars(<NotificationsPage />);
    await screen.findByText("Notification 3");

    vi.mocked(listNotifications).mockResolvedValueOnce(list([notification(2)]));
    const loadMore = document.querySelector("ul")!.parentElement!.parentElement!.lastElementChild!;
    fireEvent.click(loadMore.querySelector("button")!);
    await screen.findByText("Notification 2");
    expect(screen.getByText("Notification 3")).toBeTruthy();
    expect(listNotifications).toHaveBeenLastCalledWith({ unreadOnly: false, limit: 20, before: 3 });
  });

  it("filters to unread ones, which stay there after they are read", async () => {
    renderWithSnackbars(<NotificationsPage />);
    await screen.findByText("Notification 3");
    vi.mocked(listNotifications).mockResolvedValueOnce(list([notification(3)]));
    fireEvent.click(screen.getByRole("button", { name: "Unread" }));
    await waitFor(() => expect(screen.queryByText("Notification 1")).toBeNull());
    expect(listNotifications).toHaveBeenLastCalledWith({ unreadOnly: true, limit: 20 });

    const row = await screen.findByRole("button", { name: /Notification 3/ });
    await act(async () => fireEvent.click(row));
    expect(markNotificationRead).toHaveBeenCalledWith(3);
    expect(screen.getByRole("button", { name: /Notification 3/ })).toBeTruthy();
  });

  it("offers a retry instead of the empty state when it can't load", async () => {
    vi.mocked(listNotifications).mockResolvedValueOnce(failed("No luck"));
    renderWithSnackbars(<NotificationsPage />);
    await screen.findByText("No luck");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("Notification 3");
  });
});

it("writes ages and counts short", () => {
  const now = Date.parse("2026-12-29T12:00:00Z");
  const ages = ["2026-12-29T11:59:30Z", "2026-12-29T11:15:00Z", "2026-12-29T09:00:00Z", "2026-12-27T09:00:00Z"];
  const [justNow, ...rest] = ages.map((iso) => formatNotificationAge(iso, now));
  expect(justNow).toMatch(/now/i);
  expect(rest).toEqual(["45m ago", "3h ago", "2d ago"]);
  expect(formatNotificationAge("2026-12-01T12:00:00Z", now)).toContain("2026");
  expect([7, 99, 100].map(formatUnreadCount)).toEqual(["7", "99", "99+"]);
});
