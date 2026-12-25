'use client';

import React from 'react';
import styles from './CreateCourseModal.module.css';

export interface ArchiveCourseConfirmProps {
  courseTitle: string;
  /** The archive request is in flight */
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** "Are you sure?" popup that explains what archiving a course does. Opens over the Edit course window. */
export function ArchiveCourseConfirm({ courseTitle, busy, onConfirm, onCancel }: ArchiveCourseConfirmProps) {
  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && !busy) {
      onCancel();
    }
  };

  return (
    <div
      className={`${styles.backdrop} ${styles.confirmBackdrop}`}
      onClick={handleBackdropClick}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="archive-confirm-title"
      aria-describedby="archive-confirm-text"
    >
      <div className={`${styles.modalContainer} ${styles.confirmContainer}`}>
        <h2 id="archive-confirm-title" className={styles.confirmTitle}>
          Archive {courseTitle}?
        </h2>

        <div id="archive-confirm-text" className={styles.confirmBody}>
          {/* COPY-AUDIT: claude-opus */}
          <p>
            This hides the course from course lists and dashboards and makes it read-only for all
            members. You can unarchive it anytime, and grades, feedback, and written answers are
            always kept. Uploaded submission files may be permanently deleted after a retention
            period.
          </p>
        </div>

        <div className={styles.modalActions}>
          <button type="button" className={styles.cancelButton} onClick={onCancel} disabled={busy} autoFocus>
            Cancel
          </button>
          <button type="button" className={styles.createButton} onClick={onConfirm} disabled={busy}>
            {busy ? 'Archiving...' : 'Archive course'}
          </button>
        </div>
      </div>
    </div>
  );
}
