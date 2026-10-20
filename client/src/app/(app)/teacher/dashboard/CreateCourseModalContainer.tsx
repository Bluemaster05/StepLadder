'use client';

import { useCreateCourseForm } from '@/lib/hooks/useCreateCourseForm';
import { CreateCourseModal } from '@/app/components/course';

interface CreateCourseModalContainerProps {
  isOpen: boolean;
  onClose: () => void;
  onCourseCreated?: () => void;
}

/**
 * Container for the Create Course modal. Owning the hook here keeps the form state
 * local to the modal, so typing in it doesn't re-render the whole dashboard page.
 */
export function CreateCourseModalContainer({
  isOpen,
  onClose,
  onCourseCreated,
}: CreateCourseModalContainerProps) {
  if (!isOpen) return null;

  return (
    <CreateCourseModalInner
      isOpen={isOpen}
      onClose={onClose}
      onCourseCreated={onCourseCreated}
    />
  );
}

function CreateCourseModalInner({
  isOpen,
  onClose,
  onCourseCreated,
}: CreateCourseModalContainerProps) {
  const form = useCreateCourseForm({ onClose, onCourseCreated });

  return <CreateCourseModal isOpen={isOpen} onClose={onClose} form={form} />;
}


