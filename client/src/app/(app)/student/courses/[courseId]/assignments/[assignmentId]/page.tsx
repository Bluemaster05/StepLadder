'use client';

import { Suspense, useState } from 'react';
import { useParams } from 'next/navigation';
import { useAssignmentSteps } from '@/lib/hooks/useAssignmentSteps';
import { useStepSubmissions } from '@/lib/hooks/useStepSubmissions';
import { useToday } from '@/lib/hooks/useToday';
import { useAssignmentAttachments } from '@/lib/hooks/useAssignmentAttachments';
import { StudentAssignmentView } from '@/app/components/assignment';
import { completeStep } from '@/lib/api/steps.api';
import type { StepDisplayItem } from '@/app/components/assignment/types';

function StudentAssignmentPageContent() {
  const params = useParams();
  const assignmentId = params?.assignmentId ? Number(params.assignmentId) : 1;

  const {
    assignment,
    steps,
    setSteps,
    loading,
    expandedStepIds,
    toggleStep,
    expandOnlyStep,
    reload,
  } = useAssignmentSteps(assignmentId);
  const submission = useStepSubmissions(assignmentId, assignment, steps, setSteps, reload);
  const [completingStepId, setCompletingStepId] = useState<number | null>(null);
  const today = useToday();
  const attachments = useAssignmentAttachments(assignmentId);

  const handleCompleteStep = async (step: StepDisplayItem) => {
    try {
      setCompletingStepId(step.id);
      const currentIndex = steps.findIndex((s) => s.id === step.id);
      const nextStep =
        currentIndex !== -1 && currentIndex + 1 < steps.length
          ? steps[currentIndex + 1]
          : null;

      if (!step.isComplete) {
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
          console.error('Failed to complete step:', res.error);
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
    } catch (err) {
      console.error('Failed to complete step:', err);
    } finally {
      setCompletingStepId(null);
    }
  };

  return (
    <StudentAssignmentView
      assignment={assignment}
      steps={steps}
      loading={loading}
      expandedStepIds={expandedStepIds}
      onToggleStep={(step) => toggleStep(step)}
      submission={submission}
      today={today}
      attachments={attachments.state}
      stepAttachments={attachments.forPlace}
      onCompleteStep={handleCompleteStep}
      completingStepId={completingStepId}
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
