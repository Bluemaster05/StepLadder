import type { BrowseSubmissionFiles } from '@/app/components/zip-browser';
import type { GradeOverride } from '@/app/components/grade-override';
import type { DueDateOverride } from '@/app/components/student-override';
import type {
  GradeOverviewRolePrefix,
  StudentOverviewItem,
  StudentStepProgressItem,
} from '@/app/components/grade-overview';

export type StudentGradesRolePrefix = GradeOverviewRolePrefix;

export interface StudentAssignmentGradeItem {
  id: number;
  title: string;
  pointsEarned: number;
  /** Set when the teacher replaced the assignment's grade; `pointsEarned` is then theirs */
  gradeOverride: GradeOverride | null;
  /** The assignment's class due date, or null if none is set */
  dueDate: string | null;
  /** Set when the teacher granted a custom or extended due date */
  dueDateOverride: DueDateOverride | null;
  totalPoints: number;
  completedSteps: number;
  totalSteps: number;
  progressPercent: number;
  isComplete: boolean;
  /** Whether the student has completed or attempted any step */
  isStarted: boolean;
  steps: StudentStepProgressItem[];
  /** Steps load when the assignment is opened */
  isLoadingSteps?: boolean;
  stepsFailed?: boolean;
}

export interface StudentGradesViewProps {
  rolePrefix: StudentGradesRolePrefix;
  courseId: number;
  /** "Web Services"; empty until the course loads */
  courseTitle?: string;
  /** "Sequence 465" or the term */
  courseLabel?: string;
  archived?: boolean;
  studentId: number;
  studentName: string;
  studentEmail: string;
  assignments: StudentAssignmentGradeItem[];
  loading: boolean;
  /** The student isn't in the course, or their grades couldn't be read */
  loadError: string | null;
  onRetry: () => void;
  expandedAssignmentIds: Set<number>;
  expandedStepIds: Set<string>;
  onToggleAssignment: (assignmentId: number) => void;
  onToggleStep: (assignmentId: number, stepId: number) => void;
  /** Left out for TAs, who can't override grades, attempts or due dates. Null removes the override. */
  onOverrideStepGrade?: (assignmentId: number, stepId: number, grade: number | null) => Promise<string | null>;
  onOverrideAssignmentGrade?: (assignmentId: number, grade: number | null) => Promise<string | null>;
  onOverrideStepAttempts?: (assignmentId: number, stepId: number, extraAttempts: number | null) => Promise<string | null>;
  onOverrideAssignmentDueDate?: (assignmentId: number, dueDate: string | null) => Promise<string | null>;
  onBrowseFiles?: BrowseSubmissionFiles;
}

export type AssignmentGradeStatus = 'Completed' | 'In progress' | 'Not started';

export function assignmentGradeStatus(assignment: StudentAssignmentGradeItem): AssignmentGradeStatus {
  if (assignment.isComplete) return 'Completed';
  return assignment.isStarted ? 'In progress' : 'Not started';
}

/** Whole percent of a/b, or null when there is nothing to score. */
export function percentOf(earned: number, total: number): number | null {
  return total > 0 ? Math.round((earned / total) * 100) : null;
}

export interface StudentGradesSummary {
  pointsEarned: number;
  totalPoints: number;
  completedSteps: number;
  totalSteps: number;
  completed: number;
  inProgress: number;
  notStarted: number;
}

export function summarizeGrades(assignments: StudentAssignmentGradeItem[]): StudentGradesSummary {
  const summary: StudentGradesSummary = {
    pointsEarned: 0,
    totalPoints: 0,
    completedSteps: 0,
    totalSteps: 0,
    completed: 0,
    inProgress: 0,
    notStarted: 0,
  };
  for (const assignment of assignments) {
    summary.pointsEarned += assignment.pointsEarned;
    summary.totalPoints += assignment.totalPoints;
    summary.completedSteps += assignment.completedSteps;
    summary.totalSteps += assignment.totalSteps;
    const status = assignmentGradeStatus(assignment);
    if (status === 'Completed') summary.completed++;
    else if (status === 'In progress') summary.inProgress++;
    else summary.notStarted++;
  }
  return summary;
}

export type {
  GradeOverviewRolePrefix,
  StudentOverviewItem,
  StudentStepProgressItem,
};

/** "Sequence 465", or the term when there is no sequence number. */
export function courseGradesLabel(
  course: { sequence_number?: number | string | null; semester?: string | null; year?: number | null } | null
): string {
  if (!course) return '';
  if (course.sequence_number) return `Sequence ${course.sequence_number}`;
  return course.semester && course.year ? `${course.semester} ${course.year}` : '';
}
