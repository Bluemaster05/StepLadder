import type { AssignmentResponseDto } from '@/lib/api/assignments.api';
import type { CourseResponseDto } from '@/lib/api/courses.api';
import type { GraderQueue } from '@/app/components/assignment-grader/types';
import type { GraderWorkspaceProps } from '@/app/components/assignment-grader/GraderWorkspace';
import type { StudentCards } from '@/app/components/student-card';
import type { BrowseSubmissionFiles } from '@/app/components/zip-browser';

export interface CourseGraderViewProps {
  course: CourseResponseDto | null;
  assignments: AssignmentResponseDto[];
  /** The course and its assignments haven't loaded yet */
  headerLoading: boolean;
  queue: GraderQueue;
  gradingRunsHref?: string;
  /** Left out until it's known which grades pages the user can open */
  studentCards?: StudentCards;
  /** See GraderWorkspace */
  similarity?: GraderWorkspaceProps['similarity'];
  onBrowseFiles?: BrowseSubmissionFiles;
}
