import type { AssignmentResponseDto } from '@/lib/api/assignments.api';
import type { CourseResponseDto } from '@/lib/api/courses.api';
import type { GraderQueue } from '@/app/components/assignment-grader/types';

export interface CourseGraderViewProps {
  course: CourseResponseDto | null;
  assignments: AssignmentResponseDto[];
  queue: GraderQueue;
  gradingRunsHref?: string;
}
