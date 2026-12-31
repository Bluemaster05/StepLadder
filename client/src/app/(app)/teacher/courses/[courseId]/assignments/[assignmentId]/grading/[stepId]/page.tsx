"use client";

import { Suspense } from "react";
import { teacherGraderSimilarity } from "@/app/(app)/_similarity/GraderSimilarityContainer";
import { useParams } from "next/navigation";
import { useStepGrading } from "@/lib/hooks/useStepGrading";
import { useStudentCards } from "@/lib/hooks/useStudentCards";
import { StepGradingView } from "@/app/components/grading";
import { useSubmissionFilesModal } from "@/app/(app)/ZipBrowserModalContainer";

export default function TeacherStepGradingPage() {
  return (
    <Suspense fallback={null}>
      <TeacherStepGradingContainer />
    </Suspense>
  );
}

function TeacherStepGradingContainer() {
  const params = useParams();
  const courseId = params?.courseId ? Number(params.courseId) : 1;
  const assignmentId = params?.assignmentId ? Number(params.assignmentId) : 1;
  const stepId = params?.stepId ? Number(params.stepId) : 1;
  const { course, assignment, step, headerLoading, queue } = useStepGrading(courseId, assignmentId, stepId);
  const { onBrowseFiles, filesModal } = useSubmissionFilesModal();
  const studentCards = useStudentCards("teacher");

  return (
    <>
      <StepGradingView
        rolePrefix="teacher"
        courseId={courseId}
        assignmentId={assignmentId}
        course={course}
        assignment={assignment}
        step={step}
        headerLoading={headerLoading} queue={queue}
        studentCards={studentCards}
        similarity={teacherGraderSimilarity}
        gradingRunsHref={
          step?.gradingType?.type === "AUTOGRADE"
            ? `/teacher/courses/${courseId}/assignments/${assignmentId}/grading-runs?stepId=${stepId}`
            : undefined
        }
        onBrowseFiles={onBrowseFiles}
      />
      {filesModal}
    </>
  );
}
