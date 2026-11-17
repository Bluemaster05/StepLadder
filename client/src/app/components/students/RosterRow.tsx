"use client";

import type { ReactNode } from "react";
import { rosterInitials } from "./types";
import assignmentStyles from "@/app/components/assignment/AssignmentPage.module.css";
import styles from "./Roster.module.css";

export interface RosterRowProps {
  title: string;
  subtitle: string;
  /** Picks the avatar: lavender for students, amber for TAs, dashed for pending invites */
  variant?: "student" | "ta" | "pending";
  /** Role pill or course tags on the right */
  aside?: ReactNode;
  onOpen: () => void;
  /** Screen reader label, e.g. "View details for Ada Lovelace" */
  label: string;
}

/** One person on a roster; the whole card opens their details. */
export function RosterRow({ title, subtitle, variant = "student", aside, onOpen, label }: RosterRowProps) {
  const avatarClass =
    variant === "ta" ? styles.avatarTa : variant === "pending" ? styles.avatarPending : "";

  return (
    <button
      type="button"
      className={`${assignmentStyles.stepCard} ${styles.row} ${styles.rowButton} ${
        variant === "pending" ? styles.rowPending : ""
      }`}
      onClick={onOpen}
      aria-label={label}
      aria-haspopup="dialog"
    >
      <span className={`${styles.avatar} ${avatarClass}`} aria-hidden="true">
        {rosterInitials(title)}
      </span>
      <span className={styles.rowMain}>
        <span className={styles.rowTitle}>{title}</span>
        <span className={styles.rowMeta}>{subtitle}</span>
      </span>
      {aside}
      <svg
        className={styles.rowChevron}
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <polyline points="9 18 15 12 9 6" />
      </svg>
    </button>
  );
}
