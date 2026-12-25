'use client';

import { Skeleton } from '@/app/components/skeleton';
import EditIcon from '@mui/icons-material/Edit';
import SubjectIcon from '@mui/icons-material/Subject';
import {
  ContentEditor,
  ContentViewer,
  contentDraftFrom,
  isContentDraftEmpty,
  type ContentDraft,
  type ContentFormat,
} from '@/app/components/content-editor';
import styles from './AssignmentPage.module.css';

/** Teacher controls for editing the overview in place. */
export interface AssignmentInstructionsEditing {
  isEditing: boolean;
  draft: ContentDraft;
  isSaving: boolean;
  error: string | null;
  /** Changes when editing starts, so the rich text editor loads the saved text. */
  resetKey: number;
  onStart: () => void;
  onChange: (draft: ContentDraft) => void;
  onSave: () => void;
  onCancel: () => void;
}

export interface AssignmentInstructionsProps {
  format: ContentFormat | null | undefined;
  content: string | null | undefined;
  /** Teacher only. Without it the card only shows, and hides itself when empty. */
  editing?: AssignmentInstructionsEditing;
  /** Whether there is an overview isn't known yet */
  loading?: boolean;
}

/**
 * The assignment's overview, shown above the steps: rich text, plain text or a full HTML page.
 */
export function AssignmentInstructions({ format, content, editing, loading = false }: AssignmentInstructionsProps) {
  const isEmpty = !content || isContentDraftEmpty(contentDraftFrom(format, content));
  if (isEmpty && !editing) return null;

  return (
    <section className={styles.resources} aria-labelledby="assignment-overview-title">
      <div className={styles.resourcesHead}>
        <div className={styles.resourcesHeading}>
          <SubjectIcon sx={{ fontSize: 16 }} aria-hidden="true" />
          <h2 id="assignment-overview-title" className={styles.resourcesTitle}>
            Overview
          </h2>
        </div>
        {editing && !editing.isEditing && !loading && (
          <button type="button" className={styles.textButton} onClick={editing.onStart}>
            <EditIcon sx={{ fontSize: 16 }} aria-hidden="true" />
            {isEmpty ? 'Add overview' : 'Edit'}
          </button>
        )}
      </div>

      {editing?.isEditing ? (
        <div className={styles.overviewEditor}>
          <p className={styles.resourcesSub}>Shown to students above the steps.</p>
          {editing.error && (
            <p className={styles.resourcesError} role="alert">
              {editing.error}
            </p>
          )}
          <ContentEditor
            draft={editing.draft}
            onChange={editing.onChange}
            formats={['RICH_TEXT', 'PLAIN_TEXT', 'HTML']}
            idPrefix="assignment-overview"
            label="Overview"
            placeholder="What is this assignment about?"
            resetKey={editing.resetKey}
          />
          <div className={styles.linkFormButtons}>
            <button
              type="button"
              className={styles.smallButton}
              onClick={editing.onCancel}
              disabled={editing.isSaving}
            >
              Cancel
            </button>
            <button
              type="button"
              className={`${styles.smallButton} ${styles.smallButtonPrimary}`}
              onClick={editing.onSave}
              disabled={editing.isSaving}
            >
              {editing.isSaving ? 'Saving…' : 'Save overview'}
            </button>
          </div>
        </div>
      ) : isEmpty ? (
        <p className={styles.resourcesSub}>{loading ? <Skeleton width="min(48ch, 100%)" /> : 'No overview yet.'}</p>
      ) : (
        <div className={styles.overviewBody}>
          <ContentViewer format={format} content={content} />
        </div>
      )}
    </section>
  );
}
