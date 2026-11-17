'use client';

import { useState } from 'react';
import { deleteStep } from '@/lib/api/steps.api';

export interface StepPendingDelete {
  id: number;
  title: string;
}

/**
 * Deleting a step after the teacher confirms. `onDeleted` runs once the server has
 * removed it.
 */
export function useStepDeletion(onDeleted: (stepId: number) => void) {
  const [pending, setPending] = useState<StepPendingDelete | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const request = (step: StepPendingDelete) => {
    setError(null);
    setPending(step);
  };

  const cancel = () => {
    if (!isDeleting) setPending(null);
  };

  const confirm = async () => {
    if (!pending) return;
    setIsDeleting(true);
    setError(null);
    try {
      const res = await deleteStep(pending.id);
      if (!res.success) {
        setError(res.error?.message ?? 'Failed to delete step.');
        return;
      }
      onDeleted(pending.id);
      setPending(null);
    } catch {
      setError('An unexpected error occurred while deleting the step.');
    } finally {
      setIsDeleting(false);
    }
  };

  return { pending, isDeleting, error, request, cancel, confirm };
}
