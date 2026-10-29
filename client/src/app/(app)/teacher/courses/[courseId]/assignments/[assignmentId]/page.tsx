'use client';

import { Suspense, useCallback, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { updateAssignment } from '@/lib/api/assignments.api';
import type { StepResponseDto } from '@/lib/api/steps.api';
import { useAssignmentSteps } from '@/lib/hooks/useAssignmentSteps';
import { useStepSubmissions } from '@/lib/hooks/useStepSubmissions';
import { useStepEditing } from '@/lib/hooks/useStepEditing';
import { CreateStepModalContainer } from './CreateStepModalContainer';
import { useAssignmentNeedsGrading } from '@/lib/hooks/useAssignmentNeedsGrading';
import { TeacherAssignmentView, type StepDisplayItem } from '@/app/components/assignment';

function TeacherAssignmentPageContent() {
  const params = useParams();
  const router = useRouter();
  const assignmentId = params?.assignmentId ? Number(params.assignmentId) : 1;

  const {
    assignment,
    setAssignment,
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
  const needsGradingCount = useAssignmentNeedsGrading(steps.map((s) => s.id));

  // Create Step Modal State
  const [isCreateStepModalOpen, setIsCreateStepModalOpen] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);

  const handleTogglePublish = async () => {
    if (!assignment) return;
    const nextState = !assignment.visableToStudents;
    try {
      setIsPublishing(true);
      const res = await updateAssignment(assignment.id, {
        visableToStudents: nextState,
      });
      if (res.success && res.data) {
        setAssignment((prev) => (prev ? { ...prev, visableToStudents: nextState } : null));
      }
    } catch {
      // Handle error
    } finally {
      setIsPublishing(false);
    }
  };

  const handleStepCreated = useCallback(
    (newStep: StepResponseDto) => {
      reload();
      expandStep(newStep.id);
    },
    [reload, expandStep]
  );

  const nextOrder = steps.length > 0 ? Math.max(...steps.map((s) => s.order)) + 1 : 1;

  const handleGradeStep = (step: StepDisplayItem) => {
    const cId = params?.courseId
      ? Number(params.courseId)
      : assignment?.course?.id ?? 1;
    router.push(`/teacher/courses/${cId}/assignments/${assignmentId}/grading/${step.id}`);
  };

  return (
    <TeacherAssignmentView
      assignment={assignment}
      steps={steps}
      loading={loading}
      expandedStepIds={expandedStepIds}
      onToggleStep={(step) => toggleStep(step, true)}
      submission={submission}
      onGradeStep={handleGradeStep}
      graderHref={params?.courseId ? `/teacher/courses/${params.courseId}/assignments/${assignmentId}/grader` : undefined}
      needsGradingCount={needsGradingCount}
      gradingRunsHref={params?.courseId ? `/teacher/courses/${params.courseId}/assignments/${assignmentId}/grading-runs` : undefined}
      progressOverviewHref={params?.courseId ? `/teacher/courses/${params.courseId}/assignments/${assignmentId}/progress-overview` : undefined}
      gradeOverviewHref={params?.courseId ? `/teacher/courses/${params.courseId}/assignments/${assignmentId}/progress-overview` : undefined}
      isPublishing={isPublishing}
      onTogglePublish={handleTogglePublish}
      isStepEditing={editing.isStepEditing}
      onToggleEditStep={editing.toggleEditStep}
      isEditMode={editing.isEditMode}
      getEditDraft={editing.getEditDraft}
      getEditError={editing.getEditError}
      savingStepId={editing.savingStepId}
      onToggleEditMode={editing.toggleEditMode}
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
