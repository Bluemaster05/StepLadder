import type { Dispatch, SetStateAction, SubmitEvent } from 'react';
import type { CourseResponseDto } from '@/lib/api/courses.api';

export interface BaseAssignmentItem {
  id: number;
  title: string;
  dueDateText: string;
}

export interface StudentAssignmentItem extends BaseAssignmentItem {
  progressPercent: number;
  statusLabel: string;
  isUpcoming: boolean;
  visableToStudents?: boolean;
}

export interface TeacherAssignmentItem extends BaseAssignmentItem {
  visableToStudents: boolean;
}

export interface TaAssignmentItem extends BaseAssignmentItem {
  visableToStudents?: boolean;
}

export interface TeacherCourseStats {
  enrolledStudentsCount: number;
  taCount: number;
  needsGradingCount: number;
}

export function formatDueDate(dueDate?: string | null): string {
  if (!dueDate) return 'Due: {due date}';
  try {
    const dateObj = new Date(dueDate);
    if (!isNaN(dateObj.getTime())) {
      const formatted = dateObj.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
      return `Due: ${formatted}`;
    }
  } catch {
    // Fall back to default
  }
  return 'Due: {due date}';
}

export function formatSequenceSubtitle(course?: Partial<CourseResponseDto> | null): string {
  if (!course) return 'Sequence 465 2026';
  const seq = course.sequence_number
    ? `Sequence ${course.sequence_number}`
    : 'Sequence 465';
  const sem = course.semester ? `${course.semester} ` : '';
  const yr = course.year ? `${course.year}` : '2026';
  return `${seq} ${sem}${yr}`.trim();
}

/** Converts an ISO date string into the value format a datetime-local input expects. */
export function toDatetimeLocalString(dateStr?: string | null): string {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return '';
  }
}

/** State and actions the Create / Edit Assignment modal renders from (see useAssignmentForm). */
export interface AssignmentFormState {
  isEditMode: boolean;
  title: string;
  setTitle: Dispatch<SetStateAction<string>>;
  dueDate: string;
  setDueDate: Dispatch<SetStateAction<string>>;
  visableToStudents: boolean;
  setVisableToStudents: Dispatch<SetStateAction<boolean>>;
  isSequential: boolean;
  setIsSequential: Dispatch<SetStateAction<boolean>>;
  isLoadingDetails: boolean;
  isSubmitting: boolean;
  errorMessage: string | null;
  handleSubmit: (e: SubmitEvent<HTMLFormElement>) => void;
}
