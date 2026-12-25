'use client';

import React, { useEffect, useRef } from 'react';
import { MAX_ASSIGNMENT_TITLE_LENGTH, type AssignmentFormState } from './types';
import styles from './CreateAssignmentModal.module.css';
import { LoadError } from '@/app/components/load-error';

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
    visableToStudents,
    setVisableToStudents,
    isClosed,
    setIsClosed,
    allowLateSubmissions,
    setAllowLateSubmissions,
    isClosedByDueDate,
    isSequential,
    setIsSequential,
    isLoadingDetails,
    loadError,
    onRetryLoad,
    isSubmitting,
    errorMessage,
    handleSubmit,
  } = form;

  const dateInputRef = useRef<HTMLInputElement>(null);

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

  const formatDueDateDisplay = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
    } catch {
      return dateStr;
    }
  };

  const handleDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (!val) {
      setDueDate('');
      return;
    }

    const prevDate = dueDate ? dueDate.split('T')[0] : '';
    const [newDate, newTime] = val.split('T');

    // Default to 11:59pm (23:59) when a date is selected and time was not set or defaulted to 00:00
    if (newDate && (!newTime || (newDate !== prevDate && newTime === '00:00'))) {
      setDueDate(`${newDate}T23:59`);
    } else {
      setDueDate(val);
    }
  };

  const openDatePicker = () => {
    if (!dateInputRef.current) return;

    if (!dueDate) {
      const now = new Date();
      const pad = (n: number) => n.toString().padStart(2, '0');
      const defaultVal = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T23:59`;
      dateInputRef.current.value = defaultVal;
      setDueDate(defaultVal);
    } else {
      const [datePart, timePart] = dueDate.split('T');
      if (datePart && (!timePart || timePart === '00:00')) {
        const updated = `${datePart}T23:59`;
        dateInputRef.current.value = updated;
        setDueDate(updated);
      }
    }

    if (typeof dateInputRef.current.showPicker === 'function') {
      try {
        dateInputRef.current.showPicker();
      } catch {
        dateInputRef.current.focus();
      }
    } else {
      dateInputRef.current.focus();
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

            {/* Due Date Section */}
            <div className={styles.dueDateSection}>
              <label className={styles.sectionLabel} htmlFor="assignment-due-date">
                Due Date:
              </label>
              <div className={styles.dueDateControls}>
                <button
                  type="button"
                  className={styles.datePickerButton}
                  onClick={openDatePicker}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                    <line x1="16" y1="2" x2="16" y2="6" />
                    <line x1="8" y1="2" x2="8" y2="6" />
                    <line x1="3" y1="10" x2="21" y2="10" />
                  </svg>
                  {dueDate ? 'Change Date' : 'Pick Date'}
                </button>

                <input
                  ref={dateInputRef}
                  id="assignment-due-date"
                  type="datetime-local"
                  className={styles.hiddenDateInput}
                  value={dueDate}
                  onChange={handleDateChange}
                />

                {dueDate ? (
                  <div
                    className={styles.dateDisplay}
                    onClick={openDatePicker}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        openDatePicker();
                      }
                    }}
                    title="Click to modify date"
                  >
                    <span>{formatDueDateDisplay(dueDate)}</span>
                    <button
                      type="button"
                      className={styles.clearDateButton}
                      onClick={(e) => {
                        e.stopPropagation();
                        setDueDate('');
                      }}
                      title="Clear date"
                      aria-label="Clear due date"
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
                      >
                        <line x1="18" y1="6" x2="6" y2="18" />
                        <line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                    </button>
                  </div>
                ) : (
                  <span className={styles.noDateText}>No due date set</span>
                )}
              </div>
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
                    Make this assignment visible to students immediately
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
