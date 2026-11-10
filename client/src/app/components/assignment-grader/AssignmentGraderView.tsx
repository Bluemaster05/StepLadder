'use client';

import type { CourseResponseDto } from '@/lib/api/courses.api';
import type { AssignmentResponseDto } from '@/lib/api/assignments.api';
import type { StepResponseDto } from '@/lib/api/steps.api';
import { assignmentCourseLabels } from '@/app/components/assignment/types';
import type { GradingTimeline } from '@/app/components/grading-status';
import { GraderWorkspace } from './GraderWorkspace';
import type {
  GraderFilterTab,
  NeedsGradingSortOption,
  GradeDraft,
  StepSubmissionItem,
  StudentInfo,
} from './types';

export interface AssignmentGraderViewProps {
  course: CourseResponseDto | null;
  assignment: AssignmentResponseDto | null;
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
  filterTab: GraderFilterTab;
  onFilterTabChange: (tab: GraderFilterTab) => void;
  sortBy: NeedsGradingSortOption;
  onSortByChange: (sort: NeedsGradingSortOption) => void;
  onDraftChange: (subId: number, field: 'grade' | 'feedback', value: string) => void;
  onSaveGrade: (subId: number) => void;
  onRegrade: (subId: number) => void;
  gradingRunsHref?: string;
  courseGraderHref?: string;
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

export function AssignmentGraderView({
  course,
  assignment,
  steps,
  sortBy,
  onSortByChange,
  ...shared
}: AssignmentGraderViewProps) {
  const { label, title } = assignmentCourseLabels(assignment);
  const totalPoints = steps.reduce((sum, step) => sum + (step.points ?? 0), 0);
  const meta = [assignment?.title, plural(steps.length, 'step'), plural(totalPoints, 'point')]
    .filter(Boolean)
    .join(' · ');

  return (
    <GraderWorkspace
      {...shared}
      courseLabel={label}
      courseTitle={title || course?.title || ''}
      meta={meta}
      courseTeacherId={course?.teacher_id}
      steps={steps}
      sortBy={sortBy}
      onSortByChange={(sort) => {
        if (sort !== 'assignment') onSortByChange(sort);
      }}
    />
  );
}
