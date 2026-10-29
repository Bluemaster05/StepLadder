'use client';

import { Suspense } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAssignmentSteps } from '@/lib/hooks/useAssignmentSteps';
import { useStepSubmissions } from '@/lib/hooks/useStepSubmissions';
import { useAssignmentNeedsGrading } from '@/lib/hooks/useAssignmentNeedsGrading';
import { TaAssignmentView, type StepDisplayItem } from '@/app/components/assignment';

function TaAssignmentPageContent() {
  const params = useParams();
  const router = useRouter();
  const assignmentId = params?.assignmentId ? Number(params.assignmentId) : 1;

  const { assignment, steps, setSteps, loading, expandedStepIds, toggleStep, reload } =
    useAssignmentSteps(assignmentId);
  const submission = useStepSubmissions(assignmentId, assignment, steps, setSteps, reload);
  const needsGradingCount = useAssignmentNeedsGrading(steps.map((s) => s.id));

  const handleGradeStep = (step: StepDisplayItem) => {
    const cId = params?.courseId
      ? Number(params.courseId)
      : assignment?.course?.id ?? 1;
    router.push(`/ta/courses/${cId}/assignments/${assignmentId}/grading/${step.id}`);
  };

  return (
    <TaAssignmentView
      assignment={assignment}
      steps={steps}
      loading={loading}
      expandedStepIds={expandedStepIds}
      onToggleStep={(step) => toggleStep(step, true)}
      submission={submission}
      onGradeStep={handleGradeStep}
      graderHref={params?.courseId ? `/ta/courses/${params.courseId}/assignments/${assignmentId}/grader` : undefined}
      needsGradingCount={needsGradingCount}
      gradingRunsHref={params?.courseId ? `/ta/courses/${params.courseId}/assignments/${assignmentId}/grading-runs` : undefined}
      progressOverviewHref={params?.courseId ? `/ta/courses/${params.courseId}/assignments/${assignmentId}/progress-overview` : undefined}
      gradeOverviewHref={params?.courseId ? `/ta/courses/${params.courseId}/assignments/${assignmentId}/progress-overview` : undefined}
    />
  );
}

export default function TaAssignmentPage() {
  return (
    <Suspense fallback={null}>
      <TaAssignmentPageContent />
    </Suspense>
  );
}
