import type { Dispatch, SetStateAction, SubmitEvent } from 'react';
import type { CourseResponseDto } from '@/lib/api/courses.api';
import type { SubmissionResponseDto } from '@/lib/api/submissions.api';
import { extractId, isSubmissionGraded } from '@/app/components/assignment-grader/types';

export interface BaseAssignmentItem {
  id: number;
  title: string;
  dueDateText: string;
  dueDate: string | null;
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

/**
 * Calculates how many steps need grading in a course.
 * Groups by (stepId, studentUserId) and checks if the student's latest submission
 * for that step is ungraded.
 */
export function calculateCourseNeedsGradingCount(
  submissions: SubmissionResponseDto[],
  courseStepIds: Set<number>,
  /** Only count these users (current members); null counts everyone */
  authorIds: Set<number> | null = null
): number {
  if (!submissions || submissions.length === 0 || courseStepIds.size === 0) {
    return 0;
  }

  // Filter submissions to steps belonging to this course
  const courseSubs = submissions.filter(
    (s) => s.solution && courseStepIds.has(extractId(s.solution.step))
  );

  // Group by `${stepId}_${userId}`
  const groupMap = new Map<string, SubmissionResponseDto[]>();
  courseSubs.forEach((sub) => {
    const sId = extractId(sub.solution?.step);
    const uId = extractId(sub.solution?.user);
    if (!sId || !uId) return;
    if (authorIds && !authorIds.has(uId)) return;

    const key = `${sId}_${uId}`;
    const existing = groupMap.get(key) || [];
    existing.push(sub);
    groupMap.set(key, existing);
  });

  let needsGradingCount = 0;

  groupMap.forEach((subs) => {
    // Sort newest first
    subs.sort((a, b) => {
      const timeA = new Date(a.createdAt).getTime();
      const timeB = new Date(b.createdAt).getTime();
      return timeB - timeA || b.id - a.id;
    });

    const latest = subs[0];
    if (!isSubmissionGraded(latest)) {
      needsGradingCount++;
    }
  });

  return needsGradingCount;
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

export interface CourseHeaderLabels {
  title: string;
  /** e.g. "Sequence 465"; empty when the course has none */
  sequence: string;
  /** e.g. "Fall 2026"; empty when the course has none */
  term: string;
}

export const EMPTY_COURSE_LABELS: CourseHeaderLabels = { title: '', sequence: '', term: '' };

export function toCourseHeaderLabels(course: CourseResponseDto): CourseHeaderLabels {
  return {
    title: course.title,
    sequence: course.sequence_number ? `Sequence ${course.sequence_number}` : '',
    term: course.semester && course.year ? `${course.semester} ${course.year}` : '',
  };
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
/** The course details inputs: title, sequence number, semester and year, as typed. */
export interface CourseFormFieldsState {
  title: string;
  setTitle: Dispatch<SetStateAction<string>>;
  sequenceNumber: string;
  setSequenceNumber: Dispatch<SetStateAction<string>>;
  semester: string;
  setSemester: Dispatch<SetStateAction<string>>;
  year: string;
  setYear: Dispatch<SetStateAction<string>>;
}

export interface CourseFormState extends CourseFormFieldsState {
  isSubmitting: boolean;
  errorMessage: string | null;
  handleSubmit: (e: SubmitEvent<HTMLFormElement>) => void;
}

/** State and actions the Edit Course modal renders from (see useEditCourseForm). */
export interface EditCourseFormState extends CourseFormState {
  /** The course is archived */
  archived: boolean;
  /** An archive or unarchive request is in flight */
  archiveBusy: boolean;
  /** The course's saved title, for the archive confirmation */
  courseTitle: string;
  /** The "are you sure" popup for archiving is open */
  confirmingArchive: boolean;
  /** Unarchives the course, or opens the archive confirmation */
  handleToggleArchived: () => void;
  /** Archives the course, from the confirmation */
  confirmArchive: () => void;
  /** Closes the confirmation without archiving */
  cancelArchive: () => void;
}

export type CourseSemester = 'Summer' | 'Fall' | 'Winter';

function isCourseSemester(value: string): value is CourseSemester {
  return value === 'Summer' || value === 'Fall' || value === 'Winter';
}

/** Course details checked and converted from the form; an empty optional field is null. */
export interface ParsedCourseDetails {
  title: string;
  sequence_number: number | null;
  semester: CourseSemester | null;
  year: number | null;
}

/** Validates the course form as typed. Returns the details, or the message to show. */
export function parseCourseForm(fields: {
  title: string;
  sequenceNumber: string;
  semester: string;
  year: string;
}): { details: ParsedCourseDetails; error: null } | { details: null; error: string } {
  const fail = (error: string) => ({ details: null, error });

  const title = fields.title.trim();
  if (!title) return fail('Course Title is required.');
  if (title.length > 50) return fail('Course Title cannot exceed 50 characters.');

  let sequenceNumber: number | null = null;
  const sequenceText = fields.sequenceNumber.trim();
  if (sequenceText !== '') {
    const parsed = parseInt(sequenceText, 10);
    if (isNaN(parsed) || parsed < 0) return fail('Sequence Number must be a non-negative number.');
    sequenceNumber = parsed;
  }

  let semester: CourseSemester | null = null;
  const semesterText = fields.semester.trim();
  if (semesterText !== '') {
    if (!isCourseSemester(semesterText)) return fail('Please select a valid semester (Fall, Winter, or Summer).');
    semester = semesterText;
  }

  let year: number | null = null;
  const yearText = fields.year.trim();
  if (yearText !== '') {
    const parsed = parseInt(yearText, 10);
    if (isNaN(parsed) || parsed < 0) return fail('Year must be a non-negative number.');
    year = parsed;
  }

  return { details: { title, sequence_number: sequenceNumber, semester, year }, error: null };
}

