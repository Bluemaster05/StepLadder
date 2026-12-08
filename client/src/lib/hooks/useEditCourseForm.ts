'use client';

import { useState, type SubmitEvent } from 'react';
import {
  setCourseArchived,
  updateCourse,
  type CourseResponseDto,
  type UpdateCourseDto,
} from '@/lib/api/courses.api';
import { parseCourseForm, type EditCourseFormState } from '@/app/components/course/types';

interface UseEditCourseFormOptions {
  course: CourseResponseDto;
  onClose: () => void;
  /** Called with the course as the server returned it, after a save, archive or unarchive */
  onCourseUpdated: (course: CourseResponseDto) => void;
}

/** Tells the sidebar to reload the course list. */
function announceCoursesUpdated() {
  window.dispatchEvent(new Event('courses-updated'));
}

/**
 * Form state for the Edit Course modal: the course details, filled in from the course, and
 * archiving. Only the details that changed are sent; an emptied optional field is cleared.
 */
export function useEditCourseForm({ course, onClose, onCourseUpdated }: UseEditCourseFormOptions): EditCourseFormState {
  const [title, setTitle] = useState(course.title);
  const [sequenceNumber, setSequenceNumber] = useState(
    course.sequence_number != null ? String(course.sequence_number) : ''
  );
  const [semester, setSemester] = useState<string>(course.semester ?? '');
  const [year, setYear] = useState(course.year != null ? String(course.year) : '');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [confirmingArchive, setConfirmingArchive] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const archived = Boolean(course.archivedAt);

  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);

    const { details, error } = parseCourseForm({ title, sequenceNumber, semester, year });
    if (error !== null) {
      setErrorMessage(error);
      return;
    }

    const changes: UpdateCourseDto = {};
    if (details.title !== course.title) changes.title = details.title;
    if (details.sequence_number !== (course.sequence_number ?? null)) changes.sequence_number = details.sequence_number;
    if (details.semester !== (course.semester ?? null)) changes.semester = details.semester;
    if (details.year !== (course.year ?? null)) changes.year = details.year;

    if (Object.keys(changes).length === 0) {
      onClose();
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await updateCourse(course.id, changes);
      if (res.success && res.data) {
        announceCoursesUpdated();
        onCourseUpdated(res.data);
        onClose();
      } else {
        setErrorMessage(res.error?.message || 'Failed to save the course.');
      }
    } catch {
      setErrorMessage('An unexpected error occurred while saving the course.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const setArchived = async (archive: boolean) => {
    setErrorMessage(null);
    setArchiveBusy(true);
    try {
      const res = await setCourseArchived(course.id, archive);
      if (res.success && res.data) {
        announceCoursesUpdated();
        onCourseUpdated(res.data);
        onClose();
      } else {
        setConfirmingArchive(false);
        setErrorMessage(res.error?.message || `Failed to ${archive ? 'archive' : 'unarchive'} the course.`);
      }
    } catch {
      setConfirmingArchive(false);
      setErrorMessage('An unexpected error occurred while updating the course.');
    } finally {
      setArchiveBusy(false);
    }
  };

  // Archiving asks first; unarchiving puts the course straight back
  const handleToggleArchived = () => {
    if (archived) {
      void setArchived(false);
    } else {
      setConfirmingArchive(true);
    }
  };

  return {
    title,
    setTitle,
    sequenceNumber,
    setSequenceNumber,
    semester,
    setSemester,
    year,
    setYear,
    isSubmitting,
    errorMessage,
    handleSubmit,
    archived,
    archiveBusy,
    courseTitle: course.title,
    confirmingArchive,
    handleToggleArchived,
    confirmArchive: () => void setArchived(true),
    cancelArchive: () => setConfirmingArchive(false),
  };
}
