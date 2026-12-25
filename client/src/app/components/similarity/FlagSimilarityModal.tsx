'use client';

import { useEffect } from 'react';
import { SearchableSelect } from '@/app/components/searchable-select';
import { MAX_FLAG_NOTE_LENGTH, type SimilarityStudentDto } from './types';
import styles from './Similarity.module.css';

export interface FlagSimilarityModalProps {
  studentName: string;
  /** Who else handed in work on the step; null while they load */
  students: SimilarityStudentDto[] | null;
  otherSolutionId: number | null;
  onOtherChange: (solutionId: number | null) => void;
  note: string;
  onNoteChange: (note: string) => void;
  canSubmit: boolean;
  isSaving: boolean;
  error: string | null;
  onSubmit: () => void;
  onClose: () => void;
}

/** Flags one student's work, as similar to another's or by itself with a note. */
export function FlagSimilarityModal({
  studentName,
  students,
  otherSolutionId,
  onOtherChange,
  note,
  onNoteChange,
  canSubmit,
  isSaving,
  error,
  onSubmit,
  onClose,
}: FlagSimilarityModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div className={styles.backdrop} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className={styles.flagModal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="flag-similarity-title"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSubmit) onSubmit();
        }}
      >
        <h2 id="flag-similarity-title" className={styles.modalTitle}>
          Flag {studentName}&apos;s submission
        </h2>

        <div>
          {/* COPY-AUDIT: claude-opus */}
          <label className={styles.fieldLabel} htmlFor="flag-other-student">
            Similar to
          </label>
          <SearchableSelect
            id="flag-other-student"
            inputClassName={styles.control}
            value={otherSolutionId === null ? '' : String(otherSolutionId)}
            allOption={{ value: '', label: 'No other student' }}
            options={(students ?? []).map((student) => ({
              value: String(student.solutionId),
              label: `${student.studentName} (${student.studentEmail})`,
            }))}
            onChange={(value) => onOtherChange(value === '' ? null : Number(value))}
            disabled={students === null}
          />
        </div>

        <div>
          <label className={styles.fieldLabel} htmlFor="flag-note">
            Note{otherSolutionId !== null && ' (optional)'}
          </label>
          <textarea
            id="flag-note"
            className={styles.textarea}
            maxLength={MAX_FLAG_NOTE_LENGTH}
            value={note}
            onChange={(e) => onNoteChange(e.target.value)}
          />
          {/* COPY-AUDIT: claude-opus */}
          <p className={styles.memberMeta}>Visible to instructors and TAs only.</p>
        </div>

        {error && (
          <p className={styles.fieldError} role="alert">
            {error}
          </p>
        )}
        <div className={styles.cardActions}>
          <button type="button" className={styles.button} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={styles.primaryButton} disabled={!canSubmit}>
            {isSaving ? 'Flagging...' : 'Flag submission'}
          </button>
        </div>
      </form>
    </div>
  );
}
