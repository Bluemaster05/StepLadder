'use client';

import { useEffect, useRef } from 'react';
import styles from '@/app/components/assignment/ConfirmDeleteStepModal.module.css';

export interface ConfirmRemoveStudentModalProps {
  isOpen: boolean;
  studentName?: string;
  studentEmail?: string;
  /** Names the course in the question; "this course" when left out */
  courseTitle?: string;
  isRemoving?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmRemoveStudentModal({
  isOpen,
  studentName,
  studentEmail,
  courseTitle,
  isRemoving = false,
  error = null,
  onConfirm,
  onClose,
}: ConfirmRemoveStudentModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isRemoving) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isRemoving, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className={styles.modalBackdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isRemoving) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-remove-student-title"
    >
      <div className={styles.modalContainer} ref={modalRef}>
        <div className={styles.modalHeader}>
          <div className={styles.modalHeaderTitleGroup}>
            <div className={styles.dangerIconBadge} aria-hidden="true">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                <circle cx="8.5" cy="7" r="4" />
                <line x1="18" y1="8" x2="23" y2="13" />
                <line x1="23" y1="8" x2="18" y2="13" />
              </svg>
            </div>
            <h2 id="confirm-remove-student-title" className={styles.modalTitle}>
              Remove Student
            </h2>
          </div>
          <button
            type="button"
            className={styles.modalCloseButton}
            onClick={onClose}
            aria-label="Close dialog"
            disabled={isRemoving}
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

        <div className={styles.modalBody}>
          {error && (
            <div className={styles.modalErrorAlert} role="alert">
              {error}
            </div>
          )}
          <p className={styles.modalText}>
            Are you sure you want to remove{' '}
            <span className={styles.stepTitleHighlight}>
              {studentName || 'this student'}
            </span>
            {studentEmail ? ` (${studentEmail})` : ''} from {courseTitle || 'this course'}?
          </p>
          <p className={styles.modalSubtext}>
            They will lose access to all assignments, class materials, and progress in this course.
          </p>
        </div>

        <div className={styles.modalActions}>
          <button
            type="button"
            className={styles.cancelButton}
            onClick={onClose}
            disabled={isRemoving}
          >
            Cancel
          </button>
          <button
            type="button"
            className={styles.deleteButton}
            onClick={onConfirm}
            disabled={isRemoving}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="8.5" cy="7" r="4" />
              <line x1="18" y1="8" x2="23" y2="13" />
              <line x1="23" y1="8" x2="18" y2="13" />
            </svg>
            <span>{isRemoving ? 'Removing...' : 'Remove student'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

