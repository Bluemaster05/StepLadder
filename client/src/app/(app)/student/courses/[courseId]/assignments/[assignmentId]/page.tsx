'use client';

import { Suspense, useState } from 'react';
import { useParams } from 'next/navigation';
import { useAssignmentSteps } from '@/lib/hooks/useAssignmentSteps';
import { useStepSubmissions } from '@/lib/hooks/useStepSubmissions';
import { useToday } from '@/lib/hooks/useToday';
import { useAssignmentAttachments } from '@/lib/hooks/useAssignmentAttachments';
import { StudentAssignmentView } from '@/app/components/assignment';
import { completeStep } from '@/lib/api/steps.api';
import { isReadOnlyStep, type StepDisplayItem } from '@/app/components/assignment/types';

function StudentAssignmentPageContent() {
  const params = useParams();
  const assignmentId = params?.assignmentId ? Number(params.assignmentId) : 1;

  const {
    assignment,
    steps,
    gradeOverride,
    setSteps,
    loading,
    expandedStepIds,
    toggleStep,
    expandOnlyStep,
    reload,
  } = useAssignmentSteps(assignmentId);
  const submission = useStepSubmissions(assignmentId, assignment, steps, setSteps);
  const [completingStepId, setCompletingStepId] = useState<number | null>(null);
  const [completeError, setCompleteError] = useState<string | null>(null);
  const today = useToday();
  const attachments = useAssignmentAttachments(assignmentId);

  const handleCompleteStep = async (step: StepDisplayItem) => {
    try {
      setCompleteError(null);
      setCompletingStepId(step.id);
      const currentIndex = steps.findIndex((s) => s.id === step.id);
      const nextStep =
        currentIndex !== -1 && currentIndex + 1 < steps.length
          ? steps[currentIndex + 1]
          : null;

      // Only a step with nothing to hand in is completed here; grading completes the rest
      if (!step.isComplete && isReadOnlyStep(step)) {
        setSteps((prev) =>
          prev.map((s) =>
            s.id === step.id
              ? {
                  ...s,
                  isComplete: true,
                  grade: s.grade ?? s.points,
                  submissionStatus: 'GRADED',
                }
              : s
          )
        );
        const res = await completeStep(step.id);
        if (!res.success) {
          setCompleteError(res.error?.message ?? 'Could not mark this step complete.');
          await reload();
          return;
        }
        await reload();
      }

      if (nextStep) {
        expandOnlyStep(nextStep.id);
      } else {
        expandOnlyStep(step.id);
      }
    } catch {
      setCompleteError('Could not mark this step complete. Try again.');
      await reload();
    } finally {
      setCompletingStepId(null);
    }
  };

  return (
    <StudentAssignmentView
      assignment={assignment}
      steps={steps}
      gradeOverride={gradeOverride}
      loading={loading}
      expandedStepIds={expandedStepIds}
      onToggleStep={(step) => toggleStep(step)}
      submission={submission}
      today={today}
      attachments={attachments.state}
      stepAttachments={attachments.forPlace}
      onCompleteStep={handleCompleteStep}
      completingStepId={completingStepId}
      completeError={completeError}
    />
  );
}

export default function StudentAssignmentPage() {
  return (
    <Suspense fallback={null}>
      <StudentAssignmentPageContent />
    </Suspense>
  );
}
