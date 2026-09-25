"use client";

import { useAddStudents } from "@/lib/hooks/useAddStudents";
import { AddStudentsModal } from "@/app/components/students";

interface AddStudentsModalContainerProps {
  isOpen: boolean;
  onClose: () => void;
  courseId: number;
  enrolledUserIds: number[];
  onStudentsUpdated?: () => void;
}

/**
 * Container for the Add Students modal. Owning the hook here keeps the modal's state local to
 * the modal (as before), so typing in its search box doesn't re-render the whole students page.
 */
export function AddStudentsModalContainer({
  isOpen,
  onClose,
  courseId,
  enrolledUserIds,
  onStudentsUpdated,
}: AddStudentsModalContainerProps) {
  const state = useAddStudents({ isOpen, courseId, enrolledUserIds, onStudentsUpdated });

  return <AddStudentsModal isOpen={isOpen} onClose={onClose} state={state} />;
}
