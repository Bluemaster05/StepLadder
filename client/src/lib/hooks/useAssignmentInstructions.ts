'use client';

import { useState } from 'react';
import { updateAssignment, type AssignmentResponseDto } from '@/lib/api/assignments.api';
import {
  contentDraftFrom,
  contentDraftValue,
  type ContentDraft,
} from '@/app/components/content-editor';
import type { AssignmentInstructionsEditing } from '@/app/components/assignment/AssignmentInstructions';

/**
 * Editing the assignment's overview in place (teacher only). `onSaved` gets the updated
 * assignment.
 */
export function useAssignmentInstructions(
  assignment: AssignmentResponseDto | null,
  onSaved: (assignment: AssignmentResponseDto) => void
): AssignmentInstructionsEditing {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState<ContentDraft>(() => contentDraftFrom('RICH_TEXT', null));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);

  const onStart = () => {
    setDraft(contentDraftFrom(assignment?.instructionsFormat, assignment?.instructions));
    setResetKey((key) => key + 1);
    setError(null);
    setIsEditing(true);
  };

  const onSave = async () => {
    if (!assignment) return;
    setIsSaving(true);
    setError(null);
    const res = await updateAssignment(assignment.id, {
      instructions_format: draft.format,
      instructions: contentDraftValue(draft),
    }).catch(() => null);
    setIsSaving(false);
    if (!res?.success) {
      setError(res?.error.message ?? 'Could not save the overview. Try again.');
      return;
    }
    onSaved(res.data);
    setIsEditing(false);
  };

  return {
    isEditing,
    draft,
    isSaving,
    error,
    resetKey,
    onStart,
    onChange: setDraft,
    onSave: () => void onSave(),
    onCancel: () => setIsEditing(false),
  };
}
