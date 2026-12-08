'use client';

import { useEffect } from 'react';
import modalStyles from '@/app/components/assignment/ConfirmPublishModal.module.css';
import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import type { LabSampleDto } from './types';
import styles from './playground.module.css';

export interface ReplaceLabSampleForm {
  file: File | null;
  textContent: string;
  onFileChange: (file: File | null) => void;
  onTextChange: (value: string) => void;
  onSubmit: () => void;
  saving: boolean;
  error: string | null;
  canSubmit: boolean;
}

export interface ReplaceLabSampleModalProps {
  /** The sample being replaced; the modal is closed when null. */
  sample: LabSampleDto | null;
  onClose: () => void;
  form: ReplaceLabSampleForm;
}

/** Swaps a sample's upload (zip or file) or edits its text. Its name, expected score and runs stay. */
export function ReplaceLabSampleModal({ sample, onClose, form }: ReplaceLabSampleModalProps) {
  const isOpen = sample !== null;
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !form.saving) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, form.saving, onClose]);

  if (!sample) return null;
  const isText = sample.kind === 'TEXT';

  return (
    <div
      className={modalStyles.modalBackdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget && !form.saving) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="replace-sample-title"
    >
      <form
        className={modalStyles.modalContainer}
        onSubmit={(e) => {
          e.preventDefault();
          form.onSubmit();
        }}
      >
        <div className={modalStyles.modalHeader}>
          <h2 id="replace-sample-title" className={modalStyles.modalTitle}>
            {isText ? 'Edit' : 'Replace'} {sample.name}
          </h2>
          <button
            type="button"
            className={modalStyles.modalCloseButton}
            onClick={onClose}
            aria-label="Close dialog"
            disabled={form.saving}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className={`${modalStyles.modalBody} ${configStyles.fieldGrid}`}>
          <p className={`${configStyles.hint} ${configStyles.fieldWide}`}>
            {!isText && sample.originalName && <>Currently {sample.originalName}. </>}
            The name, expected score and past runs stay; run it again to grade the new version.
          </p>

          {isText ? (
            <label className={`${configStyles.field} ${configStyles.fieldWide}`}>
              <span className={configStyles.label}>Answer</span>
              <textarea
                className={`${configStyles.textarea} ${configStyles.mono} ${styles.sampleTextarea}`}
                value={form.textContent}
                onChange={(e) => form.onTextChange(e.target.value)}
                spellCheck={false}
                autoFocus
              />
            </label>
          ) : (
            <label className={`${configStyles.field} ${configStyles.fieldWide}`}>
              <span className={configStyles.label}>{sample.kind === 'ZIP' ? 'New zip file' : 'New file'}</span>
              <input
                type="file"
                accept={sample.kind === 'ZIP' ? '.zip' : undefined}
                onChange={(e) => form.onFileChange(e.target.files?.[0] ?? null)}
                autoFocus
              />
            </label>
          )}

          {form.error && (
            <p className={`${modalStyles.modalSubtext} ${styles.resultError} ${configStyles.fieldWide}`} role="alert">
              {form.error}
            </p>
          )}
        </div>

        <div className={modalStyles.modalActions}>
          <button type="button" className={modalStyles.cancelButton} onClick={onClose} disabled={form.saving}>
            Cancel
          </button>
          <button type="submit" className={modalStyles.publishButton} disabled={!form.canSubmit || form.saving}>
            {form.saving ? 'Saving...' : isText ? 'Save text' : 'Replace file'}
          </button>
        </div>
      </form>
    </div>
  );
}
