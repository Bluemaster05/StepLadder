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

export interface TaCourseStats {
  enrolledStudentsCount: number;
  taCount: number;
  needsGradingCount: number;
}

export function formatDueDate(dueDate?: string | null): string {
  if (!dueDate) return 'Due: {due date}';
  try {
    const trimmed = dueDate.trim();
    if (!trimmed) return 'Due: {due date}';

    // Check if it's purely a date (no time component specified, or UTC midnight default)
    const isDateOnly =
      /^\d{4}[-/]\d{2}[-/]\d{2}$/.test(trimmed) ||
      /T00:00(:00(\.000)?)?(Z|([+-]00:?00))?$/i.test(trimmed);

    if (isDateOnly) {
      const match = trimmed.match(/^(\d{4})[-/](\d{2})[-/](\d{2})/);
      if (match) {
        const year = parseInt(match[1], 10);
        const month = parseInt(match[2], 10) - 1;
        const day = parseInt(match[3], 10);
        const localDate = new Date(year, month, day);
        if (!isNaN(localDate.getTime())) {
          const formatted = localDate.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          });
          return `Due: ${formatted}`;
        }
      }
    }

    const dateObj = new Date(trimmed);
    if (!isNaN(dateObj.getTime())) {
      const hasTime =
        trimmed.includes('T') ||
        trimmed.includes(':') ||
        /\d{1,2}:\d{2}/.test(trimmed);

      if (hasTime && !isDateOnly) {
        const formatted = dateObj.toLocaleString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        });
        return `Due: ${formatted}`;
      }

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
    const trimmed = dateStr.trim();
    if (!trimmed) return '';

    // If date-only or UTC midnight default (no explicit time provided)
    const isDateOnly =
      /^\d{4}[-/]\d{2}[-/]\d{2}$/.test(trimmed) ||
      /T00:00(:00(\.000)?)?(Z|([+-]00:?00))?$/i.test(trimmed);

    if (isDateOnly) {
      const match = trimmed.match(/^(\d{4})[-/](\d{2})[-/](\d{2})/);
      if (match) {
        return `${match[1]}-${match[2]}-${match[3]}T23:59`;
      }
    }

    const d = new Date(trimmed);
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

/** State and actions the Create Course modal renders from (see useCreateCourseForm). */
export interface CourseFormState {
  title: string;
  setTitle: Dispatch<SetStateAction<string>>;
  sequenceNumber: string;
  setSequenceNumber: Dispatch<SetStateAction<string>>;
  semester: string;
  setSemester: Dispatch<SetStateAction<string>>;
  year: string;
  setYear: Dispatch<SetStateAction<string>>;
  isSubmitting: boolean;
  errorMessage: string | null;
  handleSubmit: (e: SubmitEvent<HTMLFormElement>) => void;
}

