'use client';

import { useState, useEffect, type SubmitEvent } from 'react';
import {
  createAssignment,
  updateAssignment,
  getAssignmentById,
} from '@/lib/api/assignments.api';
import {
  toDatetimeLocalString,
  type AssignmentFormState,
} from '@/app/components/course/types';

interface UseAssignmentFormOptions {
  isOpen: boolean;
  onClose: () => void;
  courseId: number;
  assignmentId?: number | null;
  onAssignmentCreated?: () => void;
}

/**
 * Form state, edit-mode loading and create/update submit for the Create / Edit Assignment modal.
 */
export function useAssignmentForm({
  isOpen,
  onClose,
  courseId,
  assignmentId,
  onAssignmentCreated,
}: UseAssignmentFormOptions): AssignmentFormState {
  const isEditMode = Boolean(assignmentId);

  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [visableToStudents, setVisableToStudents] = useState(false);
  const [isSequential, setIsSequential] = useState(false);

  const [isLoadingDetails, setIsLoadingDetails] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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
            setIsSequential(assignRes.data.stepProgressionMode === 'SEQUENTIAL');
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
      setIsSequential(false);
      setIsLoadingDetails(false);
    }
  }, [isOpen, assignmentId]);

  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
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
      let dateToSubmit = dueDate.trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateToSubmit)) {
        dateToSubmit = `${dateToSubmit}T23:59`;
      }
      const formattedDueDate = new Date(dateToSubmit).toISOString();

      if (isEditMode && assignmentId) {
        const updateRes = await updateAssignment(assignmentId, {
          title: trimmedTitle,
          course_id: courseId,
          due_date: formattedDueDate,
          visableToStudents,
          step_progression_mode: isSequential ? 'SEQUENTIAL' : 'FREE',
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
          step_progression_mode: isSequential ? 'SEQUENTIAL' : 'FREE',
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

  return {
    isEditMode,
    title,
    setTitle,
    dueDate,
    setDueDate,
    visableToStudents,
    setVisableToStudents,
    isSequential,
    setIsSequential,
    isLoadingDetails,
    isSubmitting,
    errorMessage,
    handleSubmit,
  };
}
