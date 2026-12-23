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
 * Container for the Create / Edit Assignment modal. The inner component mounts only while the
 * modal is open, so every opening starts fresh. Owning the hook there also keeps typing in the
 * form from re-rendering the whole course page.
 */
export function CreateAssignmentModalContainer({ isOpen, ...props }: CreateAssignmentModalContainerProps) {
  if (!isOpen) return null;

  return <CreateAssignmentModalInner {...props} />;
}

function CreateAssignmentModalInner({
  onClose,
  courseId,
  assignmentId,
  onAssignmentCreated,
}: Omit<CreateAssignmentModalContainerProps, 'isOpen'>) {
  const form = useAssignmentForm({ onClose, courseId, assignmentId, onAssignmentCreated });

  return <CreateAssignmentModal isOpen onClose={onClose} form={form} />;
}
