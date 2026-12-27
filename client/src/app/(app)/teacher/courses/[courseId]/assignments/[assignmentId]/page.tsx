'use client';

import { Suspense, useCallback, useState } from 'react';
import { useParams } from 'next/navigation';
import type { StepResponseDto } from '@/lib/api/steps.api';
import { useAssignmentSteps } from '@/lib/hooks/useAssignmentSteps';
import { useStepSubmissions } from '@/lib/hooks/useStepSubmissions';
import { useStepDeletion } from '@/lib/hooks/useStepDeletion';
import { StepEditorModalContainer } from './StepEditorModalContainer';
import { useAssignmentGradingCounts } from '@/lib/hooks/useAssignmentGradingCounts';
import { useSimilarityOpenCount } from '@/lib/hooks/useSimilarityOpenCount';
import { useAssignmentOverview } from '@/lib/hooks/useAssignmentOverview';
import { useToday } from '@/lib/hooks/useToday';
import { useAssignmentAttachments } from '@/lib/hooks/useAssignmentAttachments';
import { useAssignmentInstructions } from '@/lib/hooks/useAssignmentInstructions';
import { ATTACHMENT_ACCEPT } from '@/lib/api/assignment-attachments.api';
import { CreateAssignmentModalContainer } from '../../CreateAssignmentModalContainer';
import {
  ConfirmDeleteStepModal,
  TeacherAssignmentView,
  type AttachmentItem,
} from '@/app/components/assignment';
import { useSubmissionFilesModal } from '@/app/(app)/ZipBrowserModalContainer';

function TeacherAssignmentPageContent() {
  const params = useParams();
  const assignmentId = params?.assignmentId ? Number(params.assignmentId) : 1;

  const {
    assignment,
    setAssignment,
    steps,
    setSteps,
    loading,
    loadError,
    expandedStepIds,
    toggleStep,
    expandStep,
    reload,
  } = useAssignmentSteps(assignmentId);

  const submission = useStepSubmissions(assignmentId, assignment, steps, setSteps);
  const gradingCounts = useAssignmentGradingCounts(assignmentId);
  const similarityOpenCount = useSimilarityOpenCount(assignmentId);

  // The step editor: a new step (null) or a draft step being finished
  const [stepEditor, setStepEditor] = useState<{ isOpen: boolean; step: StepResponseDto | null }>({
    isOpen: false,
    step: null,
  });
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const overview = useAssignmentOverview(assignmentId, gradingCounts);
  const { onBrowseFiles, filesModal } = useSubmissionFilesModal();
  const today = useToday();
  const attachments = useAssignmentAttachments(assignmentId);
  const instructionsEditing = useAssignmentInstructions(assignment, (saved) =>
    setAssignment((prev) => (prev ? { ...prev, ...saved, course: prev.course } : saved))
  );

  const handleStepSaved = useCallback(
    (savedStep: StepResponseDto) => {
      reload();
      expandStep(savedStep.id);
    },
    [reload, expandStep]
  );

  const closeStepEditor = useCallback(() => setStepEditor((prev) => ({ ...prev, isOpen: false })), []);

  // Deleting happens from the step editor, which closes once the step is gone
  const deletion = useStepDeletion((stepId) => {
    setSteps((prev) => prev.filter((s) => s.id !== stepId));
    closeStepEditor();
  });

  const confirmRemove = (attachment: AttachmentItem, where: string) => {
    if (window.confirm(`Remove ${attachment.fileName} from this ${where}?`)) {
      void attachments.remove(attachment);
    }
  };

  const nextOrder = steps.length > 0 ? Math.max(...steps.map((s) => s.order)) + 1 : 1;

  return (
    <>
      <TeacherAssignmentView
        assignment={assignment}
        steps={steps}
        loading={loading}
        loadError={loadError}
        onRetry={() => void reload()}
        expandedStepIds={expandedStepIds}
        onToggleStep={(step) => toggleStep(step, true)}
        submission={submission}
        today={today}
        attachments={attachments.state}
        stepAttachments={attachments.forPlace}
        attachmentAccept={ATTACHMENT_ACCEPT}
        onUploadAttachments={(files) => void attachments.upload(files)}
        onAddAttachmentLink={(link) => attachments.addLink(link)}
        onRemoveAttachment={(attachment) => confirmRemove(attachment, 'assignment')}
        instructionsEditing={instructionsEditing}
        overview={overview}
        graderHref={params?.courseId ? `/teacher/courses/${params.courseId}/assignments/${assignmentId}/grader` : undefined}
        needsGradingCount={gradingCounts?.needsGrading}
        gradingRunsHref={params?.courseId ? `/teacher/courses/${params.courseId}/assignments/${assignmentId}/grading-runs` : undefined}
        liveGradingHref={params?.courseId ? `/teacher/courses/${params.courseId}/assignments/${assignmentId}/live-grading` : undefined}
        progressOverviewHref={params?.courseId ? `/teacher/courses/${params.courseId}/assignments/${assignmentId}/progress-overview` : undefined}
        similarityHref={params?.courseId ? `/teacher/courses/${params.courseId}/assignments/${assignmentId}/similarity` : undefined}
        similarityOpenCount={similarityOpenCount}
        analyticsHref={params?.courseId ? `/teacher/courses/${params.courseId}/assignments/${assignmentId}/analytics` : undefined}
        onEditSettings={() => setIsSettingsModalOpen(true)}
        settingsModal={
          <CreateAssignmentModalContainer
            isOpen={isSettingsModalOpen}
            onClose={() => setIsSettingsModalOpen(false)}
            courseId={params?.courseId ? Number(params.courseId) : assignment?.course?.id ?? 1}
            assignmentId={assignmentId}
            onAssignmentCreated={reload}
          />
        }
        onOpenCreateStep={() => setStepEditor({ isOpen: true, step: null })}
        onOpenStepEditor={(step) => setStepEditor({ isOpen: true, step })}
        createStepModal={
          <>
            <StepEditorModalContainer
              isOpen={stepEditor.isOpen}
              onClose={closeStepEditor}
              step={stepEditor.step}
              assignmentId={assignmentId}
              nextOrder={nextOrder}
              onStepSaved={handleStepSaved}
              attachments={attachments}
              onRequestDelete={deletion.request}
              isCovered={deletion.pending !== null}
            />
            {/* After the editor, so it shows on top of it */}
            <ConfirmDeleteStepModal
              isOpen={deletion.pending !== null}
              stepTitle={deletion.pending?.title ?? ''}
              isDeleting={deletion.isDeleting}
              error={deletion.error}
              onConfirm={() => void deletion.confirm()}
              onClose={deletion.cancel}
            />
          </>
        }
        onBrowseFiles={onBrowseFiles}
      />
      {filesModal}
    </>
  );
}

export default function TeacherAssignmentPage() {
  return (
    <Suspense fallback={null}>
      <TeacherAssignmentPageContent />
    </Suspense>
  );
}
