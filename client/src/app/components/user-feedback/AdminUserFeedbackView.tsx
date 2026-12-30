"use client";

import { Skeleton, SkeletonRegion, useRevealClass, skeletonLineWidth, skeletonOrder, skeletonRows } from "@/app/components/skeleton";
import { useRef, useState } from "react";
import { LoadError } from "@/app/components/load-error";
import { Pager, scrollToStart } from "@/app/components/pager";
import configStyles from "@/app/components/grader-configs/grader-configs.module.css";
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
  /** Loads it again; undefined when that would not help. */
  onRetry: (() => void) | undefined;
  typeFilter: FeedbackTypeFilter;
  onTypeFilterChange: (filter: FeedbackTypeFilter) => void;
  /** 1-based */
  page: number;
  totalPages: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  /** The feedback being deleted */
  deletingId: number | null;
  /** Left out for platform viewers, who can't delete feedback */
  onDelete?: (id: number) => void;
}

const FILTERS: { filter: FeedbackTypeFilter; label: string }[] = [
  { filter: "all", label: "All" },
  ...FEEDBACK_TYPES.map(({ type, tabLabel }) => ({ filter: type, label: tabLabel })),
];

/** The feedback users sent about StepLadder, for platform admins and viewers. */
export function AdminUserFeedbackView({
  items,
  counts,
  loading,
  error,
  onRetry,
  typeFilter,
  onTypeFilterChange,
  page,
  totalPages,
  pageSize,
  onPageChange,
  deletingId,
  onDelete,
}: AdminUserFeedbackViewProps) {
  const reveal = useRevealClass(loading);
  const topRef = useRef<HTMLDivElement>(null);
  // UI-only: which feedback is waiting for delete confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  return (
    <div className={runStyles.container} ref={topRef}>
      <div className={runStyles.titleWrapper}>
        <div className={runStyles.titleRow}>
          <h1 className={runStyles.title}>Feedback</h1>
          <div className={runStyles.titleLine} aria-hidden="true" />
        </div>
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
              {loading && !counts && <> <Skeleton width="3ch" /></>}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <LoadError message={error} onRetry={onRetry} />
      ) : loading ? (
        <SkeletonRegion label="Loading feedback...">
          <div className={styles.list}>
            {skeletonRows(5).map((row) => (
              <div key={row} className={styles.item} style={skeletonOrder(row)}>
                <div className={styles.itemHeader}>
                  <Skeleton variant="block" width="72px" height="19px" />
                  <Skeleton width="28ch" />
                  <div className={styles.itemEnd}>
                    <Skeleton width="12ch" />
                    {onDelete && <Skeleton variant="block" width="72px" height="36px" />}
                  </div>
                </div>
                <p className={styles.itemMessage}>
                  <Skeleton width={skeletonLineWidth(row)} />
                </p>
              </div>
            ))}
          </div>
        </SkeletonRegion>
      ) : items.length === 0 ? (
        <div className={runStyles.emptyState}>
          {typeFilter === "all" ? "No feedback yet" : "No feedback of this type"}
        </div>
      ) : (
        <ul className={`${styles.list} ${reveal}`}>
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
                <div className={styles.itemEnd}>
                  <time className={styles.sentAt} dateTime={item.createdAt}>
                    {formatSentAt(item.createdAt)}
                  </time>
                  {!onDelete ? null : confirmDeleteId === item.id ? (
                    <div className={styles.confirm}>
                      <button
                        type="button"
                        className={`${configStyles.button} ${configStyles.buttonDanger}`}
                        onClick={() => {
                          setConfirmDeleteId(null);
                          onDelete(item.id);
                        }}
                        disabled={deletingId !== null}
                      >
                        Delete permanently
                      </button>
                      <button
                        type="button"
                        className={configStyles.button}
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className={configStyles.button}
                      onClick={() => setConfirmDeleteId(item.id)}
                      disabled={deletingId !== null}
                    >
                      {deletingId === item.id ? "Deleting..." : "Delete"}
                    </button>
                  )}
                </div>
              </div>
              <p className={styles.itemMessage}>{item.message}</p>
            </li>
          ))}
        </ul>
      )}

      {/* Stays in place while the next page loads */}
      {counts && (
        <Pager
          page={page}
          totalPages={totalPages}
          pageSize={pageSize}
          total={counts[typeFilter]}
          onPageChange={(next) => {
            onPageChange(next);
            scrollToStart(topRef.current);
          }}
          disabled={loading}
          label="Feedback pages"
        />
      )}
    </div>
  );
}
