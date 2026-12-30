'use client';

import type { CourseResponseDto } from '@/lib/api/courses.api';
import type { AssignmentResponseDto } from '@/lib/api/assignments.api';
import type { StepResponseDto } from '@/lib/api/steps.api';
import { assignmentCourseLabels } from '@/app/components/assignment/types';
import type { StudentCards } from '@/app/components/student-card';
import type { BrowseSubmissionFiles } from '@/app/components/zip-browser';
import { GraderWorkspace, type GraderWorkspaceProps } from './GraderWorkspace';
import type { GraderQueue } from './types';

export interface AssignmentGraderViewProps {
  course: CourseResponseDto | null;
  assignment: AssignmentResponseDto | null;
  steps: StepResponseDto[];
  /** The course, assignment and steps haven't loaded yet */
  headerLoading: boolean;
  queue: GraderQueue;
  gradingRunsHref?: string;
  courseGraderHref?: string;
  studentCards?: StudentCards;
  /** See GraderWorkspace */
  similarity?: GraderWorkspaceProps['similarity'];
  onBrowseFiles?: BrowseSubmissionFiles;
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

export function AssignmentGraderView({ course, assignment, steps, headerLoading, ...shared }: AssignmentGraderViewProps) {
  const { label, title } = assignmentCourseLabels(assignment);
  const totalPoints = steps.reduce((sum, step) => sum + (step.points ?? 0), 0);
  const meta = headerLoading ? '' : [assignment?.title, plural(steps.length, 'step'), plural(totalPoints, 'point')]
    .filter(Boolean)
    .join(' · ');

  return (
    <GraderWorkspace
      {...shared}
      headerLoading={headerLoading}
      hasManualSteps={headerLoading || steps.some((step) => step.gradingType?.type === 'CHECKOFF')}
      courseLabel={label}
      courseTitle={title || course?.title || ''}
      meta={meta}
      archived={Boolean(course?.archivedAt ?? assignment?.course?.archivedAt)}
    />
  );
}
