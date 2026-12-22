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
 * Container for the Add Students modal. The inner component mounts only while the modal is open,
 * so every opening starts empty. Owning the hook there also keeps typing in the search box from
 * re-rendering the whole students page.
 */
export function AddStudentsModalContainer({ isOpen, ...props }: AddStudentsModalContainerProps) {
  if (!isOpen) return null;

  return <AddStudentsModalInner {...props} />;
}

function AddStudentsModalInner({
  onClose,
  courseId,
  enrolledUserIds,
  onStudentsUpdated,
}: Omit<AddStudentsModalContainerProps, "isOpen">) {
  const state = useAddStudents({ courseId, enrolledUserIds, onStudentsUpdated });

  return <AddStudentsModal isOpen onClose={onClose} state={state} />;
}
