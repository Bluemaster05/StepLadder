'use client';

import React, { useEffect } from 'react';
import type { EditCourseFormState } from './types';
import { CourseFormFields } from './CourseFormFields';
import { ArchiveCourseConfirm } from './ArchiveCourseConfirm';
import styles from './CreateCourseModal.module.css';

export interface EditCourseModalProps {
  isOpen: boolean;
  onClose: () => void;
  form: EditCourseFormState;
}

/** Edit a course's details, and archive or unarchive it. */
export function EditCourseModal({ isOpen, onClose, form }: EditCourseModalProps) {
  const {
    isSubmitting,
    errorMessage,
    handleSubmit,
    archived,
    archiveBusy,
    courseTitle,
    confirmingArchive,
    handleToggleArchived,
    confirmArchive,
    cancelArchive,
  } = form;
  const busy = isSubmitting || archiveBusy;

  useEffect(() => {
    if (!isOpen) return;

    // Escape closes the archive confirmation first, then the window
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (confirmingArchive) {
        if (!archiveBusy) cancelArchive();
      } else {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose, confirmingArchive, archiveBusy, cancelArchive]);

  if (!isOpen) return null;

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  return (
    <div
      className={styles.backdrop}
      onClick={handleBackdropClick}
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-course-heading"
    >
      <div className={styles.modalContainer}>
        <button type="button" className={styles.closeButton} onClick={onClose} aria-label="Close dialog">
          <svg
            width="22"
            height="22"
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

        <p id="edit-course-heading" className={styles.modalEyebrow}>
          Edit course
        </p>

        <form onSubmit={handleSubmit} className={styles.form}>
          <CourseFormFields idPrefix="edit-course" fields={form} />

          <section className={styles.archiveSection} aria-labelledby="edit-course-archive">
            <div>
              <h2 id="edit-course-archive" className={styles.archiveHeading}>
                {archived ? 'This course is archived' : 'Archive course'}
              </h2>
              <p className={styles.archiveText}>
                {archived
                  ? 'It is hidden from course lists for you, your TAs and your students. Unarchive it to bring it back.'
                  : 'Hide this course from course lists for you, your TAs and your students. Nothing is deleted, and you can unarchive it later.'}
              </p>
            </div>
            <button type="button" className={styles.archiveButton} onClick={handleToggleArchived} disabled={busy}>
              {archiveBusy
                ? archived
                  ? 'Unarchiving...'
                  : 'Archiving...'
                : archived
                  ? 'Unarchive course'
                  : 'Archive course'}
            </button>
          </section>

          {errorMessage && <div className={styles.errorMessage}>{errorMessage}</div>}

          <div className={styles.modalActions}>
            <button type="button" className={styles.cancelButton} onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className={styles.createButton} disabled={busy}>
              {isSubmitting ? 'Saving...' : 'Save changes'}
            </button>
          </div>
        </form>
      </div>

      {confirmingArchive && (
        <ArchiveCourseConfirm
          courseTitle={courseTitle}
          busy={archiveBusy}
          onConfirm={confirmArchive}
          onCancel={cancelArchive}
        />
      )}
    </div>
  );
}
