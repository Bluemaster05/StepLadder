'use client';

import { useState, useEffect, type SubmitEvent } from 'react';
import {
  createAssignment,
  updateAssignment,
  getAssignmentById,
} from '@/lib/api/assignments.api';
import {
  MAX_ASSIGNMENT_TITLE_LENGTH,
  toDatetimeLocal,
  toDatetimeLocalString,
  type AssignmentFormState,
  type BeforeOpen,
} from '@/app/components/course/types';
import { loadErrorMessage, required } from '@/lib/api/required';

interface UseAssignmentFormOptions {
  onClose: () => void;
  courseId: number;
  assignmentId?: number | null;
  onAssignmentCreated?: () => void;
}

/**
 * Form state, edit-mode loading and create/update submit for the Create / Edit Assignment modal.
 * Call it from a component that mounts when the modal opens, so each opening starts fresh.
 */
export function useAssignmentForm({
  onClose,
  courseId,
  assignmentId,
  onAssignmentCreated,
}: UseAssignmentFormOptions): AssignmentFormState {
  const isEditMode = Boolean(assignmentId);

  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [openDate, setOpenDate] = useState('');
  const [beforeOpen, setBeforeOpen] = useState<BeforeOpen>('HIDE_ASSIGNMENT');
  const [visableToStudents, setVisableToStudents] = useState(false);
  const [isClosed, setIsClosed] = useState(false);
  const [allowLateSubmissions, setAllowLateSubmissions] = useState(false);
  const [openedAt] = useState(() => Date.now());
  const [isSequential, setIsSequential] = useState(false);
  const [allowTaSimilarityResolution, setAllowTaSimilarityResolution] = useState(false);

  const [isLoadingDetails, setIsLoadingDetails] = useState(isEditMode);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Changing it loads the assignment again
  const [reloadKey, setReloadKey] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Edit mode: fill the form in from the saved assignment
  useEffect(() => {
    if (!assignmentId) return;

    let cancelled = false;
    getAssignmentById(assignmentId)
      .then((res) => {
        if (cancelled) return;
        const saved = required(res);
        if (!saved) return;
        setTitle(saved.title || '');
        setDueDate(toDatetimeLocalString(saved.due_date));
        setOpenDate(saved.open_date ? toDatetimeLocal(new Date(saved.open_date)) : '');
        setBeforeOpen(saved.beforeOpen ?? 'HIDE_ASSIGNMENT');
        setVisableToStudents(saved.visableToStudents ?? false);
        setIsClosed(saved.isClosed ?? false);
        setAllowLateSubmissions(saved.allowLateSubmissions ?? false);
        setIsSequential(saved.stepProgressionMode === 'SEQUENTIAL');
        setAllowTaSimilarityResolution(saved.allowTaSimilarityResolution ?? false);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(loadErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setIsLoadingDetails(false);
      });
    return () => {
      cancelled = true;
    };
  }, [assignmentId, reloadKey]);

  const isClosedByDueDate =
    isEditMode &&
    !isClosed &&
    !allowLateSubmissions &&
    dueDate !== '' &&
    new Date(dueDate).getTime() < openedAt;

  const onRetryLoad = () => {
    setIsLoadingDetails(true);
    setLoadError(null);
    setReloadKey((key) => key + 1);
  };

  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorMessage('Assignment title is required.');
      return;
    }
    if (trimmedTitle.length > MAX_ASSIGNMENT_TITLE_LENGTH) {
      setErrorMessage(
        `Assignment title must be ${MAX_ASSIGNMENT_TITLE_LENGTH} characters or fewer.`
      );
      return;
    }

    setIsSubmitting(true);

    try {
      let dateToSubmit = dueDate.trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateToSubmit)) {
        dateToSubmit = `${dateToSubmit}T23:59`;
      }
      const formattedDueDate = dateToSubmit ? new Date(dateToSubmit).toISOString() : null;
      const formattedOpenDate = openDate ? new Date(openDate).toISOString() : null;

      if (isEditMode && assignmentId) {
        const updateRes = await updateAssignment(assignmentId, {
          title: trimmedTitle,
          course_id: courseId,
          due_date: formattedDueDate,
          open_date: formattedOpenDate,
          beforeOpen,
          visableToStudents,
          isClosed,
          allowLateSubmissions,
          step_progression_mode: isSequential ? 'SEQUENTIAL' : 'FREE',
          allow_ta_similarity_resolution: allowTaSimilarityResolution,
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
          open_date: formattedOpenDate,
          beforeOpen,
          visableToStudents,
          allowLateSubmissions,
          step_progression_mode: isSequential ? 'SEQUENTIAL' : 'FREE',
          allow_ta_similarity_resolution: allowTaSimilarityResolution,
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
  };
}
