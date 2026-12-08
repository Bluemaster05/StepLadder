'use client';

import { useEditCourseForm } from '@/lib/hooks/useEditCourseForm';
import { EditCourseModal } from '@/app/components/course';
import type { CourseResponseDto } from '@/lib/api/courses.api';

interface EditCourseModalContainerProps {
  isOpen: boolean;
  onClose: () => void;
  /** The course as last loaded; null until it has loaded */
  course: CourseResponseDto | null;
  onCourseUpdated: (course: CourseResponseDto) => void;
}

/**
 * Container for the Edit Course modal. The inner component mounts only while the modal is open,
 * so the form starts from the course's current details every time it opens.
 */
export function EditCourseModalContainer({ isOpen, onClose, course, onCourseUpdated }: EditCourseModalContainerProps) {
  if (!isOpen || !course) return null;

  return <EditCourseModalInner course={course} onClose={onClose} onCourseUpdated={onCourseUpdated} />;
}

function EditCourseModalInner({
  course,
  onClose,
  onCourseUpdated,
}: {
  course: CourseResponseDto;
  onClose: () => void;
  onCourseUpdated: (course: CourseResponseDto) => void;
}) {
  const form = useEditCourseForm({ course, onClose, onCourseUpdated });

  return <EditCourseModal isOpen onClose={onClose} form={form} />;
}
