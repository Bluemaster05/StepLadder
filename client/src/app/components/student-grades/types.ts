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
  totalPoints: number;
  completedSteps: number;
  totalSteps: number;
  progressPercent: number;
  isComplete: boolean;
  steps: StudentStepProgressItem[];
  isLoadingSteps?: boolean;
}

export interface StudentGradesViewProps {
  rolePrefix: StudentGradesRolePrefix;
  courseId: number;
  studentId: number;
  studentName: string;
  studentEmail: string;
  assignments: StudentAssignmentGradeItem[];
  loading: boolean;
  expandedAssignmentIds: Set<number>;
  expandedStepIds: Set<string>;
  onToggleAssignment: (assignmentId: number) => void;
  onToggleStep: (assignmentId: number, stepId: number) => void;
}

export type {
  GradeOverviewRolePrefix,
  StudentOverviewItem,
  StudentStepProgressItem,
};
