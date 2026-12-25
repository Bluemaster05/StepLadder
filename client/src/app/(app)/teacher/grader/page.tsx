'use client';

import { teacherGraderSimilarity } from '@/app/(app)/_similarity/GraderSimilarityContainer';
import { GraderWorkspace } from '@/app/components/assignment-grader';
import { useAllCoursesGrader } from '@/lib/hooks/useAllCoursesGrader';
import { useStudentCards } from '@/lib/hooks/useStudentCards';
import { useSubmissionFilesModal } from '@/app/(app)/ZipBrowserModalContainer';

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/** Every course's submissions in one grader, reached from the dashboard. */
export default function AllCoursesGraderPage() {
  const { courseCount, assignments, headerLoading, queue } = useAllCoursesGrader();
  const { onBrowseFiles, filesModal } = useSubmissionFilesModal();
  const studentCards = useStudentCards('teacher');

  return (
    <>
      <GraderWorkspace
        courseLabel="All courses"
        courseTitle=""
        meta={
          courseCount === null
            ? ''
            : `${plural(assignments.length, 'assignment')} across ${plural(courseCount, 'course')}`
        }
        headerLoading={headerLoading} queue={queue}
        studentCards={studentCards}
        similarity={teacherGraderSimilarity}
        assignments={assignments}
        gradingRunsHref="/teacher/grading-runs"
        onBrowseFiles={onBrowseFiles}
      />
      {filesModal}
    </>
  );
}
