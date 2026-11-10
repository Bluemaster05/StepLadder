'use client';

import { GraderWorkspace } from '@/app/components/assignment-grader/GraderWorkspace';
import type { CourseGraderViewProps } from './types';

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

export function CourseGraderView({ course, assignments, ...shared }: CourseGraderViewProps) {
  const term = course?.semester && course?.year ? `${course.semester} ${course.year}` : '';
  const label = course?.sequence_number ? `Sequence ${course.sequence_number}` : term;

  return (
    <GraderWorkspace
      {...shared}
      courseLabel={label}
      courseTitle={course?.title ?? ''}
      meta={`All assignments · ${plural(assignments.length, 'assignment')}`}
      courseTeacherId={course?.teacher_id}
      assignments={assignments}
    />
  );
}
