'use client';

import { useState, type SubmitEvent } from 'react';
import { createCourse, type CreateCourseDto } from '@/lib/api/courses.api';
import type { CourseFormState } from '@/app/components/course/types';

interface UseCreateCourseFormOptions {
  onClose: () => void;
  onCourseCreated?: () => void;
}

type SemesterType = 'Summer' | 'Fall' | 'Winter';

function isValidSemester(val: string): val is SemesterType {
  return val === 'Summer' || val === 'Fall' || val === 'Winter';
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

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorMessage('Course Title is required.');
      return;
    }

    if (trimmedTitle.length > 50) {
      setErrorMessage('Course Title cannot exceed 50 characters.');
      return;
    }

    let parsedSequence: number | undefined;
    const trimmedSeq = sequenceNumber.trim();
    if (trimmedSeq !== '') {
      const parsed = parseInt(trimmedSeq, 10);
      if (isNaN(parsed) || parsed < 0) {
        setErrorMessage('Sequence Number must be a non-negative number.');
        return;
      }
      parsedSequence = parsed;
    }

    let parsedSemester: SemesterType | undefined;
    const trimmedSem = semester.trim();
    if (trimmedSem !== '') {
      if (!isValidSemester(trimmedSem)) {
        setErrorMessage('Please select a valid semester (Fall, Winter, or Summer).');
        return;
      }
      parsedSemester = trimmedSem;
    }

    let parsedYear: number | undefined;
    const trimmedYear = year.trim();
    if (trimmedYear !== '') {
      const parsed = parseInt(trimmedYear, 10);
      if (isNaN(parsed) || parsed < 0) {
        setErrorMessage('Year must be a non-negative number.');
        return;
      }
      parsedYear = parsed;
    }

    setIsSubmitting(true);

    try {
      const payload: CreateCourseDto = {
        title: trimmedTitle,
        ...(parsedSequence !== undefined && { sequence_number: parsedSequence }),
        ...(parsedSemester !== undefined && { semester: parsedSemester }),
        ...(parsedYear !== undefined && { year: parsedYear }),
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
