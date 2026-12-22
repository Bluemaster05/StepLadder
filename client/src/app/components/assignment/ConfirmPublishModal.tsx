'use client';

import { useEffect, useRef } from 'react';
import styles from './ConfirmPublishModal.module.css';

export interface ConfirmPublishModalProps {
  isOpen: boolean;
  assignmentTitle?: string;
  isPublishing?: boolean;
  /** Asks to hide a published assignment instead of publishing one. */
  isUnpublish?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmPublishModal({
  isOpen,
  assignmentTitle,
  isPublishing = false,
  isUnpublish = false,
  onConfirm,
  onClose,
}: ConfirmPublishModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  const actionTitle = isUnpublish ? 'Unpublish Assignment' : 'Publish Assignment';

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className={styles.modalBackdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isPublishing) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-publish-title"
    >
      <div className={styles.modalContainer} ref={modalRef}>
        <div className={styles.modalHeader}>
          <h2 id="confirm-publish-title" className={styles.modalTitle}>
            {actionTitle}
          </h2>
          <button
            type="button"
            className={styles.modalCloseButton}
            onClick={onClose}
            aria-label="Close dialog"
            disabled={isPublishing}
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
          <p className={styles.modalText}>
            Are you sure you want to {isUnpublish ? 'unpublish' : 'publish'}{' '}
            {assignmentTitle ? (
              <span className={styles.assignmentTitleHighlight}>&quot;{assignmentTitle}&quot;</span>
            ) : (
              'this assignment'
            )}
            ?
          </p>
          <p className={styles.modalSubtext}>
            {isUnpublish
              ? 'Once unpublished, this assignment and its steps will be hidden from enrolled students.'
              : 'Once published, this assignment and its unlocked steps will become visible to all enrolled students.'}
          </p>
        </div>

        <div className={styles.modalActions}>
          <button
            type="button"
            className={styles.cancelButton}
            onClick={onClose}
            disabled={isPublishing}
          >
            Cancel
          </button>
          <button
            type="button"
            className={styles.publishButton}
            onClick={onConfirm}
            disabled={isPublishing}
          >
            {isPublishing ? (isUnpublish ? 'Unpublishing...' : 'Publishing...') : actionTitle}
          </button>
        </div>
      </div>
    </div>
  );
}
