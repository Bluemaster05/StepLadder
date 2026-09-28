'use client';

import { useAssignmentForm } from '@/lib/hooks/useAssignmentForm';
import { CreateAssignmentModal } from '@/app/components/course';

interface CreateAssignmentModalContainerProps {
  isOpen: boolean;
  onClose: () => void;
  courseId: number;
  assignmentId?: number | null;
  onAssignmentCreated?: () => void;
}

/**
 * Container for the Create / Edit Assignment modal. Owning the hook here keeps the form state
 * local to the modal (as before), so typing in it doesn't re-render the whole course page.
 */
export function CreateAssignmentModalContainer({
  isOpen,
  onClose,
  courseId,
  assignmentId,
  onAssignmentCreated,
}: CreateAssignmentModalContainerProps) {
  const form = useAssignmentForm({ isOpen, onClose, courseId, assignmentId, onAssignmentCreated });

  return <CreateAssignmentModal isOpen={isOpen} onClose={onClose} form={form} />;
}
