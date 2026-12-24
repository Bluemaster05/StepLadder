"use client";

import { useRef } from "react";
import runStyles from "@/app/components/grading-runs/grading-runs.module.css";
import userStyles from "@/app/components/users/users.module.css";
import {
  FEEDBACK_TYPES,
  feedbackTypeLabel,
  formatSentAt,
  type FeedbackCounts,
  type FeedbackItem,
  type FeedbackTypeFilter,
} from "./types";
import styles from "./user-feedback.module.css";

export interface AdminUserFeedbackViewProps {
  /** The current page of feedback for the tab, newest first */
  items: FeedbackItem[];
  /** Across all pages; null until the first load */
  counts: FeedbackCounts | null;
  loading: boolean;
  /** Why loading failed */
  error: string | null;
  typeFilter: FeedbackTypeFilter;
  onTypeFilterChange: (filter: FeedbackTypeFilter) => void;
  /** 1-based */
  page: number;
  totalPages: number;
  onPreviousPage: () => void;
  onNextPage: () => void;
}

const FILTERS: { filter: FeedbackTypeFilter; label: string }[] = [
  { filter: "all", label: "All" },
  ...FEEDBACK_TYPES.map(({ type, tabLabel }) => ({ filter: type, label: tabLabel })),
];

/** The feedback users sent about StepLadder, for platform admins. */
export function AdminUserFeedbackView({
  items,
  counts,
  loading,
  error,
  typeFilter,
  onTypeFilterChange,
  page,
  totalPages,
  onPreviousPage,
  onNextPage,
}: AdminUserFeedbackViewProps) {
  // Changing page from the pager at the bottom starts the reader at the top of the list
  const topRef = useRef<HTMLDivElement>(null);
  function goToPage(change: () => void) {
    change();
    topRef.current?.closest("main")?.scrollTo({ top: 0 });
  }

  return (
    <div className={runStyles.container} ref={topRef}>
      <div className={runStyles.titleWrapper}>
        <div className={runStyles.titleRow}>
          <h1 className={runStyles.title}>Feedback</h1>
          <div className={runStyles.titleLine} aria-hidden="true" />
        </div>
        <p className={runStyles.subtitle}>What people have sent about StepLadder, newest first.</p>
      </div>

      <div className={userStyles.toolbar}>
        <div className={userStyles.chips} role="group" aria-label="Filter by type">
          {FILTERS.map(({ filter, label }) => (
            <button
              key={filter}
              type="button"
              className={`${userStyles.chip} ${typeFilter === filter ? userStyles.chipActive : ""}`}
              aria-pressed={typeFilter === filter}
              onClick={() => onTypeFilterChange(filter)}
            >
              {label}
              {counts && ` (${counts[filter]})`}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div className={`${runStyles.callout} ${runStyles.calloutWarning}`} role="alert">
          {error}
        </div>
      ) : loading ? (
        <div className={runStyles.loadingState}>Loading feedback...</div>
      ) : items.length === 0 ? (
        <div className={runStyles.emptyState}>
          {typeFilter === "all" ? "No feedback yet" : "No feedback of this type"}
        </div>
      ) : (
        <ul className={styles.list}>
          {items.map((item) => (
            <li key={item.id} className={styles.item}>
              <div className={styles.itemHeader}>
                <span className={styles.typeTag}>{feedbackTypeLabel(item.type)}</span>
                <span className={styles.author}>
                  {item.author ? (
                    <>
                      <span className={styles.authorName}>{item.author.name}</span> {item.author.email}
                    </>
                  ) : (
                    "Deleted account"
                  )}
                </span>
                <time className={styles.sentAt} dateTime={item.createdAt}>
                  {formatSentAt(item.createdAt)}
                </time>
              </div>
              <p className={styles.itemMessage}>{item.message}</p>
            </li>
          ))}
        </ul>
      )}

      {/* Stays in place while the next page loads */}
      {totalPages > 1 && (
        <nav className={userStyles.pager} aria-label="Feedback pages">
          <button
            type="button"
            className={runStyles.button}
            onClick={() => goToPage(onPreviousPage)}
            disabled={loading || page <= 1}
          >
            Previous
          </button>
          <span className={userStyles.pagerStatus}>
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            className={runStyles.button}
            onClick={() => goToPage(onNextPage)}
            disabled={loading || page >= totalPages}
          >
            Next
          </button>
        </nav>
      )}
    </div>
  );
}
