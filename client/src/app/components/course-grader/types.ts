import type { StepResponseDto } from '@/lib/api/steps.api';
import type { AssignmentResponseDto } from '@/lib/api/assignments.api';
import type { CourseResponseDto } from '@/lib/api/courses.api';
import type { GradingTimeline } from '@/app/components/grading-status';
import type {
  GradeDraft,
  StudentInfo,
  StepSubmissionItem,
} from '@/app/components/assignment-grader/types';

export type CourseGraderSortOption = 'recent' | 'assignment' | 'step';
export type CourseGraderFilterTab = 'needs-grading' | 'graded';

export interface CourseAssignmentGroup {
  assignmentId: number;
  assignmentTitle: string;
  items: StepSubmissionItem[];
}

export interface CourseStepGroup {
  stepId: number;
  step: StepResponseDto;
  assignmentId: number;
  assignmentTitle: string;
  items: StepSubmissionItem[];
}

export interface CourseGraderViewProps {
  course: CourseResponseDto | null;
  assignments: AssignmentResponseDto[];
  steps: StepResponseDto[];
  loading: boolean;
  submissionItems: StepSubmissionItem[];
  studentMap: Map<number, StudentInfo>;
  gradeDrafts: Record<number, GradeDraft>;
  savingSubIds: Set<number>;
  saveSuccessIds: Set<number>;
  saveErrors: Record<number, string>;
  gradingTimelines: Record<number, GradingTimeline>;
  gradingClockOffsetMs: number;
  regradingSubIds: Set<number>;
  regradeErrors: Record<number, string>;
  filterTab: CourseGraderFilterTab;
  onFilterTabChange: (tab: CourseGraderFilterTab) => void;
  sortBy: CourseGraderSortOption;
  onSortByChange: (sort: CourseGraderSortOption) => void;
  onDraftChange: (subId: number, field: 'grade' | 'feedback', value: string) => void;
  onSaveGrade: (subId: number) => void;
  onRegrade: (subId: number) => void;
  gradingRunsHref?: string;
}
