'use client';

import { useState, type SubmitEvent } from 'react';
import { createCourse, type CreateCourseDto } from '@/lib/api/courses.api';
import { parseCourseForm, type CourseFormState } from '@/app/components/course/types';

interface UseCreateCourseFormOptions {
  onClose: () => void;
  onCourseCreated?: () => void;
}

/**
 * Form state, validation, and submission logic for the Create Course modal.
 */
export function useCreateCourseForm({
  onClose,
  onCourseCreated,
}: UseCreateCourseFormOptions): CourseFormState {

  const [title, setTitle] = useState('');
  const [sequenceNumber, setSequenceNumber] = useState('');
  const [semester, setSemester] = useState('');
  const [year, setYear] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);


  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);

    const { details, error } = parseCourseForm({ title, sequenceNumber, semester, year });
    if (error !== null) {
      setErrorMessage(error);
      return;
    }

    setIsSubmitting(true);

    try {
      const payload: CreateCourseDto = {
        title: details.title,
        ...(details.sequence_number !== null && { sequence_number: details.sequence_number }),
        ...(details.semester !== null && { semester: details.semester }),
        ...(details.year !== null && { year: details.year }),
      };

      const res = await createCourse(payload);

      if (res.success) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('courses-updated'));
        }
        onCourseCreated?.();
        onClose();
      } else {
        setErrorMessage(res.error?.message || 'Failed to create course.');
      }
    } catch {
      setErrorMessage('An unexpected error occurred while creating the course.');
    } finally {
      setIsSubmitting(false);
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
  };
}
