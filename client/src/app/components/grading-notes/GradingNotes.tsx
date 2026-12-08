'use client';

import { ContentViewer, isContentDraftEmpty, contentDraftFrom, type ContentFormat } from '@/app/components/content-editor';
import styles from './grading-notes.module.css';

export interface GradingNotesProps {
  format: ContentFormat | null | undefined;
  content: string | null | undefined;
  /** Starts collapsed (e.g. on the assignment page) instead of open (e.g. while grading). */
  collapsed?: boolean;
}

/**
 * A step's grading notes for the teacher and TAs: what to look for when grading.
 * Renders nothing when the step has none.
 */
export function GradingNotes({ format, content, collapsed = false }: GradingNotesProps) {
  if (!content || isContentDraftEmpty(contentDraftFrom(format, content))) return null;
  return (
    <details className={styles.notes} open={!collapsed}>
      <summary className={styles.summary}>
        <span className={styles.summaryLeft}>
          <span className={styles.title}>Grading notes</span>
          <span className={styles.badge}>
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="4" y="11" width="16" height="10" rx="2" />
              <path d="M8 11V7a4 4 0 0 1 8 0v4" />
            </svg>
            Staff only
          </span>
        </span>
        <svg
          className={styles.chevron}
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </summary>
      <div className={styles.body}>
        <ContentViewer format={format} content={content} />
      </div>
    </details>
  );
}
