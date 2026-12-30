import type { Dispatch, SetStateAction, SubmitEvent } from 'react';
import type { AssignmentResponseDto } from '@/lib/api/assignments.api';
import type { CourseResponseDto } from '@/lib/api/courses.api';

export interface BaseAssignmentItem {
  id: number;
  title: string;
  dueDateText: string;
  dueDate: string | null;
  /** Students can't hand in work any more */
  isClosed: boolean;
  /** When it opens to students; null once it has */
  opensAt: string | null;
}

export interface StudentAssignmentItem extends BaseAssignmentItem {
  progressPercent: number;
  /** Whether the student has completed or attempted any step. */
  isStarted: boolean;
  statusLabel: string;
  visableToStudents?: boolean;
}

export interface TeacherAssignmentItem extends BaseAssignmentItem {
  visableToStudents: boolean;
}

export interface TaAssignmentItem extends BaseAssignmentItem {
  visableToStudents?: boolean;
}

/** Each is null when it couldn't be loaded. */
export interface TeacherCourseStats {
  enrolledStudentsCount: number | null;
  taCount: number | null;
  needsGradingCount: number | null;
}

/** Each is null when it couldn't be loaded. */
export interface TaCourseStats {
  enrolledStudentsCount: number | null;
  taCount: number | null;
  needsGradingCount: number | null;
}

export function formatDueDate(dueDate?: string | null): string {
  if (!dueDate) return 'No due date';
  try {
    const trimmed = dueDate.trim();
    if (!trimmed) return 'No due date';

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
  return 'No due date';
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
    return isNaN(d.getTime()) ? '' : toDatetimeLocal(d);
  } catch {
    return '';
  }
}

/** A date in the value format a datetime-local input expects. */
export function toDatetimeLocal(d: Date): string {
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** What students see of a published assignment until it opens. */
export type BeforeOpen = AssignmentResponseDto['beforeOpen'];

/** State and actions the Create / Edit Assignment modal renders from (see useAssignmentForm). */
export interface AssignmentFormState {
  isEditMode: boolean;
  title: string;
  setTitle: Dispatch<SetStateAction<string>>;
  dueDate: string;
  setDueDate: Dispatch<SetStateAction<string>>;
  /** Empty when it opens as soon as it is published */
  openDate: string;
  setOpenDate: Dispatch<SetStateAction<string>>;
  beforeOpen: BeforeOpen;
  setBeforeOpen: Dispatch<SetStateAction<BeforeOpen>>;
  visableToStudents: boolean;
  setVisableToStudents: Dispatch<SetStateAction<boolean>>;
  /** Closed by hand, whatever the due date */
  isClosed: boolean;
  setIsClosed: Dispatch<SetStateAction<boolean>>;
  allowLateSubmissions: boolean;
  setAllowLateSubmissions: Dispatch<SetStateAction<boolean>>;
  /** With the form as it stands, the due date is what closes the assignment */
  isClosedByDueDate: boolean;
  isSequential: boolean;
  setIsSequential: Dispatch<SetStateAction<boolean>>;
  /** TAs may confirm and dismiss similarity flags */
  allowTaSimilarityResolution: boolean;
  setAllowTaSimilarityResolution: Dispatch<SetStateAction<boolean>>;
  isLoadingDetails: boolean;
  /** Why the saved assignment couldn't be loaded. There's no form then: saving it would clear the assignment */
  loadError: string | null;
  onRetryLoad: () => void;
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

export const MAX_ASSIGNMENT_TITLE_LENGTH = 50;
export const MAX_COURSE_TITLE_LENGTH = 50;
export const MAX_COURSE_SEQUENCE_NUMBER = 999_999;
export const MAX_COURSE_YEAR = 9999;

/** Validates the course form as typed. Returns the details, or the message to show. */
export function parseCourseForm(fields: {
  title: string;
  sequenceNumber: string;
  semester: string;
  year: string;
}): { details: ParsedCourseDetails; error: null } | { details: null; error: string } {
  const fail = (error: string) => ({ details: null, error });

  const title = fields.title.trim();
  if (!title) return fail('Course title is required.');
  if (title.length > MAX_COURSE_TITLE_LENGTH) {
    return fail(`Course title must be ${MAX_COURSE_TITLE_LENGTH} characters or fewer.`);
  }

  let sequenceNumber: number | null = null;
  const sequenceText = fields.sequenceNumber.trim();
  if (sequenceText !== '') {
    if (!/^\d+$/.test(sequenceText)) {
      return fail('Sequence number must be a non-negative whole number.');
    }
    const parsed = Number(sequenceText);
    if (!Number.isSafeInteger(parsed) || parsed > MAX_COURSE_SEQUENCE_NUMBER) {
      return fail(`Sequence number must be at most ${MAX_COURSE_SEQUENCE_NUMBER.toLocaleString('en-US')}.`);
    }
    sequenceNumber = parsed;
  }

  let semester: CourseSemester | null = null;
  const semesterText = fields.semester.trim();
  if (semesterText !== '') {
    if (!isCourseSemester(semesterText)) return fail('Select a valid semester (Fall, Winter, or Summer).');
    semester = semesterText;
  }

  let year: number | null = null;
  const yearText = fields.year.trim();
  if (yearText !== '') {
    if (!/^\d+$/.test(yearText)) {
      return fail('Year must be a non-negative whole number.');
    }
    const parsed = Number(yearText);
    if (!Number.isSafeInteger(parsed) || parsed > MAX_COURSE_YEAR) {
      return fail(`Year must be at most ${MAX_COURSE_YEAR}.`);
    }
    year = parsed;
  }

  return { details: { title, sequence_number: sequenceNumber, semester, year }, error: null };
}


/** The switch that mutes a course's notifications for the user (see useCourseMute) */
export interface CourseMuteState {
  /** Null until it's known */
  muted: boolean | null;
  saving: boolean;
  /** Why it couldn't be loaded */
  loadError: string | null;
  onRetry: () => void;
  onToggle: (muted: boolean) => void;
}
