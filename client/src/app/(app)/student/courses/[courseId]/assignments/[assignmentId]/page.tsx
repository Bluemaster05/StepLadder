'use client';

import { Suspense, useState } from 'react';
import { useParams } from 'next/navigation';
import { useAssignmentSteps } from '@/lib/hooks/useAssignmentSteps';
import { useStepSubmissions } from '@/lib/hooks/useStepSubmissions';
import { useStepActivity } from '@/lib/hooks/useStepActivity';
import { useToday } from '@/lib/hooks/useToday';
import { useAssignmentAttachments } from '@/lib/hooks/useAssignmentAttachments';
import { StudentAssignmentView } from '@/app/components/assignment';
import { completeStep } from '@/lib/api/steps.api';
import { isReadOnlyStep, type StepDisplayItem } from '@/app/components/assignment/types';
import { actionErrors } from '@/lib/notifications';
import { loadErrorMessage } from '@/lib/api/required';
import { useSubmissionFilesModal } from '@/app/(app)/ZipBrowserModalContainer';

const actionError = actionErrors('complete-step');

function StudentAssignmentPageContent() {
  const params = useParams();
  const assignmentId = params?.assignmentId ? Number(params.assignmentId) : 1;

  const {
    assignment,
    steps,
    gradeOverride,
    dueDateOverride,
    setSteps,
    loading,
    loadError,
    expandedStepIds,
    toggleStep,
    expandOnlyStep,
    reload,
  } = useAssignmentSteps(assignmentId);
  const attachments = useAssignmentAttachments(assignmentId);
  const submission = useStepSubmissions(assignmentId, assignment, steps, setSteps, attachments.reload);
  const [completingStepId, setCompletingStepId] = useState<number | null>(null);
  const { onBrowseFiles, filesModal } = useSubmissionFilesModal();
  const today = useToday();
  useStepActivity(expandedStepIds, assignment !== null && !assignment.course?.archivedAt);

  const handleCompleteStep = async (step: StepDisplayItem) => {
    try {
      actionError.clear();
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
          actionError.show(res.error.message);
          await reload();
          return;
        }
        await Promise.all([reload(), attachments.reload()]);
      }

      if (nextStep) {
        expandOnlyStep(nextStep.id);
      } else {
        expandOnlyStep(step.id);
      }
    } catch (err) {
      actionError.show(loadErrorMessage(err));
      await reload();
    } finally {
      setCompletingStepId(null);
    }
  };

  return (
    <>
      <StudentAssignmentView
        assignment={assignment}
        steps={steps}
        gradeOverride={gradeOverride}
        dueDateOverride={dueDateOverride}
        loading={loading}
        loadError={loadError}
        onRetry={() => void reload()}
        expandedStepIds={expandedStepIds}
        onToggleStep={(step) => toggleStep(step)}
        submission={submission}
        today={today}
        attachments={attachments.state}
        stepAttachments={attachments.forPlace}
        onCompleteStep={handleCompleteStep}
        completingStepId={completingStepId}
        onBrowseFiles={onBrowseFiles}
      />
      {filesModal}
    </>
  );
}

export default function StudentAssignmentPage() {
  return (
    <Suspense fallback={null}>
      <StudentAssignmentPageContent />
    </Suspense>
  );
}
