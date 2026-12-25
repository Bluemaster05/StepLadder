import type { GradeOverride } from '@/app/components/grade-override';
import type { AttemptOverride, DueDateOverride } from '@/app/components/student-override';

export type StepProgressStatus = 'Completed' | 'In progress' | 'Not started';

export type GradeOverviewRolePrefix = 'teacher' | 'ta';
export type ProgressOverviewRolePrefix = GradeOverviewRolePrefix;

export interface StudentStepSubmissionItem {
  id: number;
  content?: string | null;
  grade?: number | null;
  feedbackHtml?: string | null;
  status?: string;
  gradingError?: string | null;
  gradedBy?: {
    id: number;
    email: string;
    firstName?: string;
    lastName?: string;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export interface StudentStepProgressItem {
  id: number;
  order: number;
  title: string;
  points: number;
  score: number;
  /** Set when the teacher replaced the step's grade; `score` is then theirs */
  gradeOverride: GradeOverride | null;
  /** Set when the teacher granted extra attempts on this step */
  attemptOverride: AttemptOverride | null;
  status: StepProgressStatus;
  isComplete: boolean;
  isUnlocked: boolean;
  isCurrent: boolean;
  attemptsCount: number;
  maxAttempts?: number | null;
  gradingType?: string;
  submissionType?: string;
  completionCriterion?: string;
  submissions: StudentStepSubmissionItem[];
}

export interface StudentOverviewItem {
  id: number; // student user ID
  name: string;
  email: string;
  completedSteps: number;
  totalSteps: number;
  progressPercent: number;
  isComplete: boolean;
  /** Whether they have completed or attempted any step */
  isStarted: boolean;
  pointsEarned: number;
  /** Set when the teacher replaced the assignment's grade; `pointsEarned` is then theirs */
  gradeOverride: GradeOverride | null;
  /** Set when the teacher granted a custom or extended due date */
  dueDateOverride: DueDateOverride | null;
  totalPoints: number;
  steps?: StudentStepProgressItem[];
  isLoadingSteps?: boolean;
  /** Loading the steps failed; opening the student again tries again */
  stepsFailed?: boolean;
}

export function studentProgressStatus(student: StudentOverviewItem): StepProgressStatus {
  if (student.isComplete) return 'Completed';
  return student.isStarted ? 'In progress' : 'Not started';
}

export function stepProgressStatus(step: { isComplete: boolean; attempts: number }): StepProgressStatus {
  if (step.isComplete) return 'Completed';
  return step.attempts > 0 ? 'In progress' : 'Not started';
}

