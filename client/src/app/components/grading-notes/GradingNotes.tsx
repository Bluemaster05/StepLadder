'use client';

import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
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
        <span className={styles.title}>Grading notes</span>
        <span className={styles.badge}>
          <LockOutlinedIcon sx={{ fontSize: 13 }} aria-hidden="true" />
          Staff only
        </span>
      </summary>
      <div className={styles.body}>
        <ContentViewer format={format} content={content} />
      </div>
    </details>
  );
}
