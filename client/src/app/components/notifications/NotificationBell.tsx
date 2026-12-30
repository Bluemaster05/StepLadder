"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { formatUnreadCount } from "./types";
import styles from "./notifications.module.css";

export interface NotificationBellProps {
  unreadCount: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The panel, while it's open */
  children: ReactNode;
}

/** The bell in the top bar, with how many notifications are unread, and the panel under it. */
export function NotificationBell({ unreadCount, open, onOpenChange, children }: NotificationBellProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      onOpenChange(false);
      buttonRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  return (
    <div className={styles.bell}>
      <button
        ref={buttonRef}
        type="button"
        className={styles.bellButton}
        aria-expanded={open}
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
        onClick={() => onOpenChange(!open)}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
        {unreadCount > 0 && (
          <span className={styles.badge} aria-hidden="true">
            {formatUnreadCount(unreadCount)}
          </span>
        )}
      </button>
      {open && (
        <>
          <div className={styles.backdrop} onClick={() => onOpenChange(false)} aria-hidden="true" />
          {children}
        </>
      )}
    </div>
  );
}
