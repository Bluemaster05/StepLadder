'use client';

import { Suspense } from 'react';
import { teacherGraderSimilarity } from '@/app/(app)/_similarity/GraderSimilarityContainer';
import { GraderWorkspace } from '@/app/components/assignment-grader';
import { plural } from '@/app/components/assignment-grader/graderDisplay';
import { useAllCoursesGrader } from '@/lib/hooks/useAllCoursesGrader';
import { useStudentCards } from '@/lib/hooks/useStudentCards';
import { useSubmissionFilesModal } from '@/app/(app)/ZipBrowserModalContainer';

/** Every course's submissions in one grader, reached from the dashboard. */
export default function AllCoursesGraderPage() {
  return (
    <Suspense fallback={null}>
      <AllCoursesGraderContainer />
    </Suspense>
  );
}

function AllCoursesGraderContainer() {
  const { courses, assignments, headerLoading, queue } = useAllCoursesGrader();
  const { onBrowseFiles, filesModal } = useSubmissionFilesModal();
  const studentCards = useStudentCards('teacher');

  return (
    <>
      <GraderWorkspace
        courseLabel="All courses"
        courseTitle=""
        meta={
          headerLoading
            ? ''
            : `${plural(assignments.length, 'assignment')} across ${plural(courses.length, 'course')}`
        }
        headerLoading={headerLoading} queue={queue}
        studentCards={studentCards}
        similarity={teacherGraderSimilarity}
        courses={courses}
        assignments={assignments}
        gradingRunsHref="/teacher/grading-runs"
        onBrowseFiles={onBrowseFiles}
      />
      {filesModal}
    </>
  );
}
