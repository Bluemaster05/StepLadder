'use client';

import { Suspense } from 'react';
import { useParams } from 'next/navigation';
import { useAssignmentGrader } from '@/lib/hooks/useAssignmentGrader';
import { useStudentCards } from '@/lib/hooks/useStudentCards';
import { taGraderSimilarity } from '@/app/(app)/_similarity/GraderSimilarityContainer';
import { AssignmentGraderView } from '@/app/components/assignment-grader';
import { useSubmissionFilesModal } from '@/app/(app)/ZipBrowserModalContainer';

export default function TaAssignmentGraderPage() {
  return (
    <Suspense fallback={null}>
      <TaAssignmentGraderContainer />
    </Suspense>
  );
}

function TaAssignmentGraderContainer() {
  const params = useParams();
  const courseId = params?.courseId ? Number(params.courseId) : 1;
  const assignmentId = params?.assignmentId ? Number(params.assignmentId) : 1;
  const { course, assignment, steps, headerLoading, queue } = useAssignmentGrader(courseId, assignmentId);
  const { onBrowseFiles, filesModal } = useSubmissionFilesModal();
  const studentCards = useStudentCards('ta');
  const hasAutogradedSteps = steps.some((step) => step.gradingType?.type === 'AUTOGRADE');

  return (
    <>
      <AssignmentGraderView
        course={course}
        assignment={assignment}
        steps={steps}
        headerLoading={headerLoading} queue={queue}
        studentCards={studentCards}
        similarity={taGraderSimilarity}
        courseGraderHref={`/courses/${courseId}/grader`}
        gradingRunsHref={
          hasAutogradedSteps
            ? `/ta/courses/${courseId}/assignments/${assignmentId}/grading-runs`
            : undefined
        }
        onBrowseFiles={onBrowseFiles}
      />
      {filesModal}
    </>
  );
}
