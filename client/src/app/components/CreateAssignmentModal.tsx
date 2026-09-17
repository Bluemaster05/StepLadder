'use client';

import React, { useState, useEffect, useRef } from 'react';
import styles from './CreateAssignmentModal.module.css';
import {
  createAssignment,
  updateAssignment,
  getAssignmentById,
} from '@/lib/api/assignments.api';

interface CreateAssignmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  courseId: number;
  assignmentId?: number | null;
  onAssignmentCreated?: () => void;
}

function toDatetimeLocalString(dateStr?: string | null): string {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return '';
  }
}

export function CreateAssignmentModal({
  isOpen,
  onClose,
  courseId,
  assignmentId,
  onAssignmentCreated,
}: CreateAssignmentModalProps) {
  const isEditMode = Boolean(assignmentId);

  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [visableToStudents, setVisableToStudents] = useState(false);

  const [isLoadingDetails, setIsLoadingDetails] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const dateInputRef = useRef<HTMLInputElement>(null);

  // Load existing assignment data if in edit mode, or reset if in create mode
  useEffect(() => {
    if (!isOpen) return;

    setErrorMessage(null);
    setIsSubmitting(false);

    if (assignmentId) {
      setIsLoadingDetails(true);
      async function loadAssignmentForEdit() {
        try {
          const assignRes = await getAssignmentById(assignmentId as number);

          if (assignRes.success && assignRes.data) {
            setTitle(assignRes.data.title || '');
            setDueDate(toDatetimeLocalString(assignRes.data.due_date));
            setVisableToStudents(assignRes.data.visableToStudents ?? false);
          }
        } catch {
          setErrorMessage('Failed to load assignment details for editing.');
        } finally {
          setIsLoadingDetails(false);
        }
      }
      loadAssignmentForEdit();
    } else {
      // Create mode: reset form
      setTitle('');
      setDueDate('');
      setVisableToStudents(false);
      setIsLoadingDetails(false);
    }
  }, [isOpen, assignmentId]);

  if (!isOpen) return null;

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorMessage('Assignment Name is required.');
      return;
    }

    if (!dueDate) {
      setErrorMessage('Due Date is required.');
      return;
    }

    setIsSubmitting(true);

    try {
      const formattedDueDate = new Date(dueDate).toISOString();

      if (isEditMode && assignmentId) {
        const updateRes = await updateAssignment(assignmentId, {
          title: trimmedTitle,
          course_id: courseId,
          due_date: formattedDueDate,
          visableToStudents,
        });

        if (!updateRes.success) {
          setErrorMessage(updateRes.error?.message ?? 'Failed to update assignment.');
          setIsSubmitting(false);
          return;
        }
      } else {
        const createRes = await createAssignment({
          title: trimmedTitle,
          course_id: courseId,
          due_date: formattedDueDate,
          visableToStudents,
        });

        if (!createRes.success || !createRes.data) {
          setErrorMessage(createRes.error?.message ?? 'Failed to create assignment.');
          setIsSubmitting(false);
          return;
        }
      }

      onAssignmentCreated?.();
      onClose();
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'An unexpected error occurred.';
      setErrorMessage(message);
    } finally {
      setIsSubmitting(false);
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
        ) : (
          <form onSubmit={handleSubmit} className={styles.form}>
            {/* Header row: Assignment Name with underline */}
            <div className={styles.titleRow}>
              <div className={styles.titleInputWrapper}>
                <input
                  id="modal-assignment-title"
                  type="text"
                  className={styles.titleInput}
                  placeholder="Assignment Name"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  autoFocus
                  required
                />
              </div>
              <div className={styles.titleLine} />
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
                  onClick={() => {
                    if (dateInputRef.current) {
                      if (typeof dateInputRef.current.showPicker === 'function') {
                        dateInputRef.current.showPicker();
                      } else {
                        dateInputRef.current.focus();
                      }
                    }
                  }}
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
                  onChange={(e) => setDueDate(e.target.value)}
                />

                {dueDate ? (
                  <div
                    className={styles.dateDisplay}
                    onClick={() => {
                      if (dateInputRef.current) {
                        if (typeof dateInputRef.current.showPicker === 'function') {
                          dateInputRef.current.showPicker();
                        } else {
                          dateInputRef.current.focus();
                        }
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        dateInputRef.current?.showPicker?.();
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

            {/* Publish to Students Option */}
            <div className={styles.publishSection}>
              <label className={styles.checkboxLabel}>
                <input
                  type="checkbox"
                  className={styles.checkboxInput}
                  checked={visableToStudents}
                  onChange={(e) => setVisableToStudents(e.target.checked)}
                />
                <span>Publish to students</span>
              </label>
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
