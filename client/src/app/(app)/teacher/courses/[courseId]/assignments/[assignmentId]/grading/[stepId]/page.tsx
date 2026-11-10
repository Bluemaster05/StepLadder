"use client";

import { useParams } from "next/navigation";
import { useStepGrading } from "@/lib/hooks/useStepGrading";
import { StepGradingView } from "@/app/components/grading";

export default function TeacherStepGradingPage() {
  const params = useParams();
  const courseId = params?.courseId ? Number(params.courseId) : 1;
  const assignmentId = params?.assignmentId ? Number(params.assignmentId) : 1;
  const stepId = params?.stepId ? Number(params.stepId) : 1;

  const grading = useStepGrading(courseId, assignmentId, stepId);

  return (
    <StepGradingView
      rolePrefix="teacher"
      courseId={courseId}
      assignmentId={assignmentId}
      course={grading.course}
      assignment={grading.assignment}
      step={grading.step}
      loading={grading.loading}
      studentGroups={grading.studentGroups}
      studentMap={grading.studentMap}
      gradeDrafts={grading.gradeDrafts}
      savingSubIds={grading.savingSubIds}
      saveSuccessIds={grading.saveSuccessIds}
      saveErrors={grading.saveErrors}
      gradingTimelines={grading.gradingTimelines}
      gradingClockOffsetMs={grading.gradingClockOffsetMs}
      regradingSubIds={grading.regradingSubIds}
      regradeErrors={grading.regradeErrors}
      onRegrade={grading.onRegrade}
      gradingRunsHref={
        grading.step?.gradingType?.type === "AUTOGRADE"
          ? `/teacher/courses/${courseId}/assignments/${assignmentId}/grading-runs?stepId=${stepId}`
          : undefined
      }
      onDraftChange={grading.onDraftChange}
      onSaveGrade={grading.onSaveGrade}
    />
  );
}
