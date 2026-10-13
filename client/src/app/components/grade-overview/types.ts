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
  pointsEarned: number;
  totalPoints: number;
  steps?: StudentStepProgressItem[];
  isLoadingSteps?: boolean;
}

export function formatStudentDisplayName(email: string): string {
  const handle = email.split('@')[0] || 'Student';
  return handle.charAt(0).toUpperCase() + handle.slice(1);
}
