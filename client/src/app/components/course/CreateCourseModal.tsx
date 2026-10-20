'use client';

import React, { useEffect } from 'react';
import type { CourseFormState } from './types';
import styles from './CreateCourseModal.module.css';

export interface CreateCourseModalProps {
  isOpen: boolean;
  onClose: () => void;
  form: CourseFormState;
}

export function CreateCourseModal({ isOpen, onClose, form }: CreateCourseModalProps) {
  const {
    title,
    setTitle,
    sequenceNumber,
    setSequenceNumber,
    semester,
    setSemester,
    year,
    setYear,
    isSubmitting,
    errorMessage,
    handleSubmit,
  } = form;

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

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
      aria-labelledby="modal-course-title"
    >
      <div className={styles.modalContainer}>
        {/* Close Button */}
        <button
          type="button"
          className={styles.closeButton}
          onClick={onClose}
          aria-label="Close dialog"
        >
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

        <form onSubmit={handleSubmit} className={styles.form}>
          {/* Header row: Course Title with underline */}
          <div className={styles.titleRow}>
            <div className={styles.titleInputWrapper}>
              <input
                id="modal-course-title"
                type="text"
                className={styles.titleInput}
                placeholder="Course Title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={50}
                autoFocus
                required
              />
            </div>
            <div className={styles.titleLine} />
          </div>

          {/* Fields Container */}
          <div className={styles.fieldsContainer}>
            {/* Sequence Number */}
            <div className={styles.formGroup}>
              <label className={styles.fieldLabel} htmlFor="modal-sequence-number">
                <span>Sequence Number</span>
                <span className={styles.optionalTag}>Optional</span>
              </label>
              <input
                id="modal-sequence-number"
                type="number"
                min="0"
                className={styles.input}
                placeholder="e.g. 465"
                value={sequenceNumber}
                onChange={(e) => setSequenceNumber(e.target.value)}
              />
              <span className={styles.fieldHelp}>Course catalog or sequence number</span>
            </div>

            {/* Two column row: Semester and Year */}
            <div className={styles.fieldsRow}>
              {/* Semester */}
              <div className={styles.formGroup}>
                <label className={styles.fieldLabel} htmlFor="modal-semester">
                  <span>Semester</span>
                  <span className={styles.optionalTag}>Optional</span>
                </label>
                <div className={styles.selectWrapper}>
                  <select
                    id="modal-semester"
                    className={styles.selectInput}
                    value={semester}
                    onChange={(e) => setSemester(e.target.value)}
                  >
                    <option value="">None / Not specified</option>
                    <option value="Fall">Fall</option>
                    <option value="Winter">Winter</option>
                    <option value="Summer">Summer</option>
                  </select>
                  <div className={styles.selectArrow} aria-hidden="true">
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  </div>
                </div>
                <span className={styles.fieldHelp}>Term in which the course is offered</span>
              </div>

              {/* Year */}
              <div className={styles.formGroup}>
                <label className={styles.fieldLabel} htmlFor="modal-year">
                  <span>Year</span>
                  <span className={styles.optionalTag}>Optional</span>
                </label>
                <input
                  id="modal-year"
                  type="number"
                  min="1900"
                  max="2100"
                  className={styles.input}
                  placeholder="e.g. 2026"
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                />
                <span className={styles.fieldHelp}>Academic offering year</span>
              </div>
            </div>
          </div>

          {/* Error Message */}
          {errorMessage && <div className={styles.errorMessage}>{errorMessage}</div>}

          {/* Modal Actions */}
          <div className={styles.modalActions}>
            <button
              type="button"
              className={styles.cancelButton}
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={styles.createButton}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Creating...' : 'Create Course'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
