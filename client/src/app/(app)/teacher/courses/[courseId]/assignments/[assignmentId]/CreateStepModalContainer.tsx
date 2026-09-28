'use client';

import type { StepResponseDto } from '@/lib/api/steps.api';
import { useCreateStepForm } from '@/lib/hooks/useCreateStepForm';
import { CreateStepModal } from '@/app/components/assignment';

interface CreateStepModalContainerProps {
  isOpen: boolean;
  onClose: () => void;
  assignmentId: number;
  nextOrder?: number;
  onStepCreated?: (newStep: StepResponseDto) => void;
}

/**
 * Container for the Create Step modal. Owning the hook here keeps the form state local to the
 * modal (as before), so typing in it doesn't re-render the whole assignment page.
 */
export function CreateStepModalContainer({
  isOpen,
  onClose,
  assignmentId,
  nextOrder,
  onStepCreated,
}: CreateStepModalContainerProps) {
  const form = useCreateStepForm({ isOpen, onClose, assignmentId, nextOrder, onStepCreated });

  return <CreateStepModal isOpen={isOpen} onClose={onClose} form={form} />;
}
