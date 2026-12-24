'use client';

import { GraderWorkspace } from '@/app/components/assignment-grader';
import { useAllCoursesGrader } from '@/lib/hooks/useAllCoursesGrader';

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/** Every course's submissions in one grader, reached from the dashboard. */
export default function AllCoursesGraderPage() {
  const { courseCount, assignments, queue } = useAllCoursesGrader();

  return (
    <GraderWorkspace
      courseLabel="All courses"
      courseTitle=""
      meta={
        courseCount === null
          ? ''
          : `${plural(assignments.length, 'assignment')} across ${plural(courseCount, 'course')}`
      }
      queue={queue}
      assignments={assignments}
      gradingRunsHref="/teacher/grading-runs"
    />
  );
}
