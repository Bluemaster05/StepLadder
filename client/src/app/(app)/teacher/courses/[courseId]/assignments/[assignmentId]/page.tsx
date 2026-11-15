'use client';

import { Suspense, useCallback, useState } from 'react';
import { useParams } from 'next/navigation';
import type { StepResponseDto } from '@/lib/api/steps.api';
import { useAssignmentSteps } from '@/lib/hooks/useAssignmentSteps';
import { useStepSubmissions } from '@/lib/hooks/useStepSubmissions';
import { useStepEditing } from '@/lib/hooks/useStepEditing';
import { CreateStepModalContainer } from './CreateStepModalContainer';
import { useAssignmentSubmissions } from '@/lib/hooks/useAssignmentSubmissions';
import { useAssignmentOverview } from '@/lib/hooks/useAssignmentOverview';
import { useToday } from '@/lib/hooks/useToday';
import { useAssignmentAttachments } from '@/lib/hooks/useAssignmentAttachments';
import { ATTACHMENT_ACCEPT } from '@/lib/api/assignment-attachments.api';
import { CreateAssignmentModalContainer } from '../../CreateAssignmentModalContainer';
import { TeacherAssignmentView } from '@/app/components/assignment';

function TeacherAssignmentPageContent() {
  const params = useParams();
  const assignmentId = params?.assignmentId ? Number(params.assignmentId) : 1;

  const {
    assignment,
    steps,
    setSteps,
    loading,
    expandedStepIds,
    toggleStep,
    expandStep,
    reload,
  } = useAssignmentSteps(assignmentId);

  const submission = useStepSubmissions(assignmentId, assignment, steps, setSteps, reload);
  const editing = useStepEditing(steps, setSteps, expandStep);
  const courseId = params?.courseId ? Number(params.courseId) : assignment?.course?.id ?? 0;
  const staffSubmissions = useAssignmentSubmissions(courseId, steps.map((s) => s.id));
  const { needsGradingCount } = staffSubmissions;

  // Create Step Modal State
  const [isCreateStepModalOpen, setIsCreateStepModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const overview = useAssignmentOverview(
    assignmentId,
    staffSubmissions.submissions,
    staffSubmissions.authorIds
  );
  const today = useToday();
  const attachments = useAssignmentAttachments(assignmentId);

  const handleStepCreated = useCallback(
    (newStep: StepResponseDto) => {
      reload();
      expandStep(newStep.id);
    },
    [reload, expandStep]
  );

  const nextOrder = steps.length > 0 ? Math.max(...steps.map((s) => s.order)) + 1 : 1;

  return (
    <TeacherAssignmentView
      assignment={assignment}
      steps={steps}
      loading={loading}
      expandedStepIds={expandedStepIds}
      onToggleStep={(step) => toggleStep(step, true)}
      submission={submission}
      today={today}
      attachments={attachments.state}
      attachmentAccept={ATTACHMENT_ACCEPT}
      onUploadAttachments={(files) => void attachments.upload(files)}
      onRemoveAttachment={(attachment) => {
        if (window.confirm(`Remove ${attachment.fileName} from this assignment?`)) {
          void attachments.remove(attachment.id);
        }
      }}
      overview={overview}
      graderHref={params?.courseId ? `/teacher/courses/${params.courseId}/assignments/${assignmentId}/grader` : undefined}
      needsGradingCount={needsGradingCount}
      gradingRunsHref={params?.courseId ? `/teacher/courses/${params.courseId}/assignments/${assignmentId}/grading-runs` : undefined}
      progressOverviewHref={params?.courseId ? `/teacher/courses/${params.courseId}/assignments/${assignmentId}/progress-overview` : undefined}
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
      isStepEditing={editing.isStepEditing}
      onToggleEditStep={editing.toggleEditStep}
      isEditMode={editing.isEditMode}
      getEditDraft={editing.getEditDraft}
      getEditError={editing.getEditError}
      savingStepId={editing.savingStepId}
      onEditDraftChange={editing.handleEditDraftChange}
      onEditHtmlFileUpload={editing.handleEditHtmlFileUpload}
      onCancelEditStep={editing.handleCancelEditStep}
      onSaveStep={editing.handleSaveStep}
      onPublishStep={editing.handlePublishStep}
      onSaveDraftStep={editing.handleSaveDraftStep}
      onDeleteStep={editing.handleDeleteStep}
      deletingStepId={editing.deletingStepId}
      graderConfigOptions={editing.graderConfigOptions}
      platformMaxUploadMb={editing.platformMaxUploadMb}
      getGraderBuild={editing.getGraderBuild}
      onOpenCreateStep={() => {
        editing.exitAllEditing();
        setIsCreateStepModalOpen(true);
      }}

      createStepModal={
        <CreateStepModalContainer
          isOpen={isCreateStepModalOpen}
          onClose={() => setIsCreateStepModalOpen(false)}
          assignmentId={assignmentId}
          nextOrder={nextOrder}
          onStepCreated={handleStepCreated}
        />
      }
    />
  );
}

export default function TeacherAssignmentPage() {
  return (
    <Suspense fallback={null}>
      <TeacherAssignmentPageContent />
    </Suspense>
  );
}
