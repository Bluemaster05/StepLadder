"use client";

import { Suspense } from "react";
import { taGraderSimilarity } from "@/app/(app)/_similarity/GraderSimilarityContainer";
import { useParams } from "next/navigation";
import { useStepGrading } from "@/lib/hooks/useStepGrading";
import { useStudentCards } from "@/lib/hooks/useStudentCards";
import { StepGradingView } from "@/app/components/grading";
import { useSubmissionFilesModal } from "@/app/(app)/ZipBrowserModalContainer";

export default function TaStepGradingPage() {
  return (
    <Suspense fallback={null}>
      <TaStepGradingContainer />
    </Suspense>
  );
}

function TaStepGradingContainer() {
  const params = useParams();
  const courseId = params?.courseId ? Number(params.courseId) : 1;
  const assignmentId = params?.assignmentId ? Number(params.assignmentId) : 1;
  const stepId = params?.stepId ? Number(params.stepId) : 1;
  const { course, assignment, step, headerLoading, queue } = useStepGrading(courseId, assignmentId, stepId);
  const { onBrowseFiles, filesModal } = useSubmissionFilesModal();
  const studentCards = useStudentCards("ta");

  return (
    <>
      <StepGradingView
        rolePrefix="ta"
        courseId={courseId}
        assignmentId={assignmentId}
        course={course}
        assignment={assignment}
        step={step}
        headerLoading={headerLoading} queue={queue}
        studentCards={studentCards}
        similarity={taGraderSimilarity}
        gradingRunsHref={
          step?.gradingType?.type === "AUTOGRADE"
            ? `/ta/courses/${courseId}/assignments/${assignmentId}/grading-runs?stepId=${stepId}`
            : undefined
        }
        onBrowseFiles={onBrowseFiles}
      />
      {filesModal}
    </>
  );
}
