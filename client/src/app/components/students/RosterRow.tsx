"use client";

import { useId, type ReactNode } from "react";
import { rosterInitials } from "./types";
import assignmentStyles from "@/app/components/assignment/AssignmentPage.module.css";
import styles from "./Roster.module.css";

export interface RosterRowProps {
  title: string;
  subtitle: string;
  /** Picks the avatar: lavender for students, amber for TAs, dashed for pending invites */
  variant?: "student" | "ta" | "pending";
  /** Role pill on the right */
  aside?: ReactNode;
  /** Opens the person's details dialog, or toggles the inline details when `expanded` is set */
  onOpen: () => void;
  /** Screen reader label, e.g. "View details for Ada Lovelace" */
  label: string;
  /** Set to make the row expand in place (down arrow) instead of opening a dialog */
  expanded?: boolean;
  /** Shown under the row while it is expanded */
  details?: ReactNode;
}

function ChevronIcon({ className }: { className: string }) {
  return (
    <svg
      className={className}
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
  );
}

function RowContent({ title, subtitle, variant, aside }: Pick<RosterRowProps, "title" | "subtitle" | "variant" | "aside">) {
  const avatarClass =
    variant === "ta" ? styles.avatarTa : variant === "pending" ? styles.avatarPending : "";
  return (
    <>
      <span className={`${styles.avatar} ${avatarClass}`} aria-hidden="true">
        {rosterInitials(title)}
      </span>
      <span className={styles.rowMain}>
        <span className={styles.rowTitle}>{title}</span>
        <span className={styles.rowMeta}>{subtitle}</span>
      </span>
      {aside}
    </>
  );
}

/** One person on a roster; the whole card opens (or expands to show) their details. */
export function RosterRow({
  title,
  subtitle,
  variant = "student",
  aside,
  onOpen,
  label,
  expanded,
  details,
}: RosterRowProps) {
  const detailsId = useId();
  const pendingClass = variant === "pending" ? styles.rowPending : "";

  if (expanded === undefined) {
    return (
      <button
        type="button"
        className={`${assignmentStyles.stepCard} ${styles.row} ${styles.rowButton} ${pendingClass}`}
        onClick={onOpen}
        aria-label={label}
        aria-haspopup="dialog"
      >
        <RowContent title={title} subtitle={subtitle} variant={variant} aside={aside} />
        <ChevronIcon className={styles.rowChevron} />
      </button>
    );
  }

  return (
    <div
      className={`${assignmentStyles.stepCard} ${expanded ? assignmentStyles.stepCardExpanded : ""} ${pendingClass}`}
    >
      <button
        type="button"
        className={`${styles.row} ${styles.rowButton} ${styles.rowToggle}`}
        onClick={onOpen}
        aria-label={label}
        aria-expanded={expanded}
        aria-controls={detailsId}
      >
        <RowContent title={title} subtitle={subtitle} variant={variant} aside={aside} />
        <ChevronIcon className={`${styles.rowChevron} ${styles.rowChevronDown} ${expanded ? styles.rowChevronOpen : ""}`} />
      </button>
      {expanded && (
        <div id={detailsId} className={styles.rowDetails}>
          {details}
        </div>
      )}
    </div>
  );
}
