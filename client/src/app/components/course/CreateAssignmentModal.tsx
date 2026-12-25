'use client';

import React, { useEffect } from 'react';
import { DateTimeField } from './DateTimeField';
import {
  MAX_ASSIGNMENT_TITLE_LENGTH,
  toDatetimeLocal,
  type AssignmentFormState,
  type BeforeOpen,
} from './types';
import styles from './CreateAssignmentModal.module.css';
import { LoadError } from '@/app/components/load-error';

const BEFORE_OPEN_OPTIONS: { value: BeforeOpen; title: string; description?: string }[] = [
  { value: 'HIDE_ASSIGNMENT', title: 'Hide assignment' },
  {
    value: 'HIDE_STEPS',
    title: 'Hide steps only',
    description: 'Students can see the title, due date, instructions, and resources',
  },
];

/** Work is due at the end of the day unless another time was picked. */
function endOfDayByDefault(picked: string, previous: string): string {
  const [date, time] = picked.split('T');
  const dateChanged = date !== previous.split('T')[0];
  return !time || (dateChanged && time === '00:00') ? `${date}T23:59` : picked;
}

function endOfToday(): string {
  const date = new Date();
  date.setHours(23, 59, 0, 0);
  return toDatetimeLocal(date);
}

function startOfTomorrow(): string {
  const date = new Date();
  date.setHours(24, 0, 0, 0);
  return toDatetimeLocal(date);
}

export interface CreateAssignmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  form: AssignmentFormState;
}

export function CreateAssignmentModal({ isOpen, onClose, form }: CreateAssignmentModalProps) {
  const {
    isEditMode,
    title,
    setTitle,
    dueDate,
    setDueDate,
    openDate,
    setOpenDate,
    beforeOpen,
    setBeforeOpen,
    visableToStudents,
    setVisableToStudents,
    isClosed,
    setIsClosed,
    allowLateSubmissions,
    setAllowLateSubmissions,
    isClosedByDueDate,
    isSequential,
    setIsSequential,
    allowTaSimilarityResolution,
    setAllowTaSimilarityResolution,
    isLoadingDetails,
    loadError,
    onRetryLoad,
    isSubmitting,
    errorMessage,
    handleSubmit,
  } = form;

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  const trimmedLength = title.trim().length;
  const displayLength = title.length;
  const isOverLimit = trimmedLength > MAX_ASSIGNMENT_TITLE_LENGTH;
  const isNearLimit = !isOverLimit && displayLength >= MAX_ASSIGNMENT_TITLE_LENGTH - 5;

  return (
    <div
      className={styles.backdrop}
      onClick={handleBackdropClick}
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-assignment-title"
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

        {isLoadingDetails ? (
          <div className={styles.loadingContainer}>
            Loading assignment details...
          </div>
        ) : loadError ? (
          <LoadError bare message={loadError} onRetry={onRetryLoad} />
        ) : (
          <form onSubmit={handleSubmit} className={styles.form}>
            {/* Header row: Assignment Name with underline and live character count */}
            <div className={styles.titleBlock}>
              <div className={styles.titleRow}>
                <div className={styles.titleInputWrapper}>
                  <input
                    id="modal-assignment-title"
                    type="text"
                    className={styles.titleInput}
                    placeholder="Assignment Name"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    aria-describedby="modal-assignment-title-count"
                    aria-invalid={isOverLimit || undefined}
                    autoFocus
                    required
                  />
                </div>
                <div
                  className={`${styles.titleLine} ${isOverLimit ? styles.titleLineError : ''}`}
                />
              </div>
              <div
                id="modal-assignment-title-count"
                className={`${styles.charCount} ${
                  isOverLimit
                    ? styles.charCountOver
                    : isNearLimit
                    ? styles.charCountNear
                    : ''
                }`}
                aria-live="polite"
              >
                {isOverLimit
                  ? `${trimmedLength} / ${MAX_ASSIGNMENT_TITLE_LENGTH} characters — must be ${MAX_ASSIGNMENT_TITLE_LENGTH} or fewer`
                  : `${displayLength} / ${MAX_ASSIGNMENT_TITLE_LENGTH} characters`}
              </div>
            </div>

            {/* Open and Due Date Sections */}
            <div className={styles.dueDateSection}>
              <DateTimeField
                id="assignment-open-date"
                label="Open Date:"
                value={openDate}
                onChange={setOpenDate}
                defaultValue={startOfTomorrow}
                emptyText="Opens when published"
                clearLabel="Clear open date"
              />

              {openDate && (
                <fieldset className={styles.beforeOpen}>
                  <legend className={styles.sectionLabel}>Until it opens:</legend>
                  {BEFORE_OPEN_OPTIONS.map((option) => (
                    <label key={option.value} className={styles.checkboxLabel}>
                      <input
                        type="radio"
                        name="before-open"
                        className={styles.checkboxInput}
                        checked={beforeOpen === option.value}
                        onChange={() => setBeforeOpen(option.value)}
                      />
                      <div className={styles.checkboxContent}>
                        <span className={styles.checkboxTitle}>{option.title}</span>
                        {option.description && (
                          <span className={styles.checkboxDescription}>{option.description}</span>
                        )}
                      </div>
                    </label>
                  ))}
                </fieldset>
              )}

              <DateTimeField
                id="assignment-due-date"
                label="Due Date:"
                value={dueDate}
                onChange={setDueDate}
                defaultValue={endOfToday}
                adjust={endOfDayByDefault}
                emptyText="No due date set"
                clearLabel="Clear due date"
              />
            </div>

            {/* Assignment Options Section */}
            <div className={styles.optionsSection}>
              <label className={styles.checkboxLabel}>
                <input
                  type="checkbox"
                  className={styles.checkboxInput}
                  checked={visableToStudents}
                  onChange={(e) => setVisableToStudents(e.target.checked)}
                />
                <div className={styles.checkboxContent}>
                  <span className={styles.checkboxTitle}>Publish to students</span>
                  <span className={styles.checkboxDescription}>
                    {openDate
                      ? 'Unpublished assignments stay hidden after the open date'
                      : 'Make this assignment visible to students immediately'}
                  </span>
                </div>
              </label>

              <label className={styles.checkboxLabel}>
                <input
                  id="modal-assignment-sequential"
                  type="checkbox"
                  className={styles.checkboxInput}
                  checked={isSequential}
                  onChange={(e) => setIsSequential(e.target.checked)}
                />
                <div className={styles.checkboxContent}>
                  <span className={styles.checkboxTitle}>Sequential steps</span>
                  <span className={styles.checkboxDescription}>
                    The next step only unlocks after the previous step is completed
                  </span>
                </div>
              </label>

              {dueDate && (
                <label className={styles.checkboxLabel}>
                  <input
                    type="checkbox"
                    className={styles.checkboxInput}
                    checked={allowLateSubmissions}
                    onChange={(e) => setAllowLateSubmissions(e.target.checked)}
                  />
                  <div className={styles.checkboxContent}>
                    <span className={styles.checkboxTitle}>Allow late submissions</span>
                    {isClosedByDueDate && (
                      <span className={styles.checkboxDescription}>
                        Closed because the due date has passed
                      </span>
                    )}
                  </div>
                </label>
              )}

              {isEditMode && (
                <label className={styles.checkboxLabel}>
                  <input
                    type="checkbox"
                    className={styles.checkboxInput}
                    checked={isClosed}
                    onChange={(e) => setIsClosed(e.target.checked)}
                  />
                  <div className={styles.checkboxContent}>
                    <span className={styles.checkboxTitle}>Close assignment</span>
                    <span className={styles.checkboxDescription}>
                      Students can still view their work, but cannot submit
                    </span>
                  </div>
                </label>
              )}

              <label className={styles.checkboxLabel}>
                <input
                  type="checkbox"
                  className={styles.checkboxInput}
                  checked={allowTaSimilarityResolution}
                  onChange={(e) => setAllowTaSimilarityResolution(e.target.checked)}
                />
                <div className={styles.checkboxContent}>
                  <span className={styles.checkboxTitle}>TAs can resolve similarity flags</span>
                  <span className={styles.checkboxDescription}>
                    Allow TAs to confirm or dismiss flags in addition to viewing and adding them
                  </span>
                </div>
              </label>
            </div>

            {/* Error Message */}
            {errorMessage && (
              <div className={styles.errorMessage} role="alert">
                {errorMessage}
              </div>
            )}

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
                {isSubmitting
                  ? isEditMode
                    ? 'Saving...'
                    : 'Creating...'
                  : isEditMode
                  ? 'Save Changes'
                  : 'Create Assignment'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
