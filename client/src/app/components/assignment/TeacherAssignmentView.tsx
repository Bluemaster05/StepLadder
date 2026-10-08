'use client';

import { useState, type ChangeEvent, type ReactNode } from 'react';
import Link from 'next/link';
import type { GraderConfigOption } from '@/app/components/grader-configs/types';
import { AssignmentHeader } from './AssignmentHeader';
import { TeacherAssignmentControls } from './TeacherAssignmentControls';
import { ConfirmDeleteStepModal } from './ConfirmDeleteStepModal';
import {
  StepsSectionHeader,
  StepsLoadingState,
  StepsEmptyState,
  AddStepCard,
} from './StepsListParts';
import { StepCard, StepGradeButton } from './StepCard';
import { StepEditForm } from './StepEditForm';
import { StepInstructions } from './StepInstructions';
import { StepSubmissionArea } from './StepSubmissionArea';
import {
  isStepLocked,
  type BaseAssignmentViewProps,
  type StepDisplayItem,
  type StepEditDraft,
} from './types';
import styles from '@/app/(app)/assignments/[id]/assignment.module.css';

export interface TeacherAssignmentViewProps extends BaseAssignmentViewProps {
  onGradeStep: (step: StepDisplayItem) => void;

  // Publishing
  isPublishing: boolean;
  onTogglePublish: () => void;

  // Step editing
  isEditMode: boolean;
  getEditDraft: (step: StepDisplayItem) => StepEditDraft;
  getEditError: (stepId: number) => string | null;
  savingStepId: number | null;
  onToggleEditMode: () => void;
  onEditDraftChange: (stepId: number, patch: Partial<StepEditDraft>) => void;
  onEditHtmlFileUpload: (stepId: number, e: ChangeEvent<HTMLInputElement>) => void;
  onCancelEditStep: (stepId: number) => void;
  onSaveStep: (stepId: number) => void;
  onDeleteStep?: (stepId: number) => Promise<boolean> | void;
  deletingStepId?: number | null;

  // Step creation
  onOpenCreateStep: () => void;
  createStepModal: ReactNode;

  /** Link to this assignment's grading runs, if there is one. */
  gradingRunsHref?: string;

  /** Link to this assignment's grade overview page. */
  gradeOverviewHref?: string;

  /** Grader config choices for autograded steps being edited. */
  graderConfigOptions?: GraderConfigOption[];
  /** Platform-wide upload maximum in MB, for file upload steps being edited. */
  platformMaxUploadMb?: number | null;
}

export function TeacherAssignmentView({
  assignment,
  steps,
  loading,
  expandedStepIds,
  onToggleStep,
  submission,
  onGradeStep,
  isPublishing,
  onTogglePublish,
  isEditMode,
  getEditDraft,
  getEditError,
  savingStepId,
  onToggleEditMode,
  onEditDraftChange,
  onEditHtmlFileUpload,
  onCancelEditStep,
  onSaveStep,
  onDeleteStep,
  deletingStepId,
  onOpenCreateStep,
  createStepModal,
  gradingRunsHref,
  gradeOverviewHref,
  graderConfigOptions,
  platformMaxUploadMb,
}: TeacherAssignmentViewProps) {
  const [stepPendingDelete, setStepPendingDelete] = useState<StepDisplayItem | null>(null);

  const handleOpenDeleteConfirm = (step: StepDisplayItem) => {
    setStepPendingDelete(step);
  };

  const handleCloseDeleteConfirm = () => {
    if (!deletingStepId) {
      setStepPendingDelete(null);
    }
  };

  const handleConfirmDeleteStep = async () => {
    if (!stepPendingDelete || !onDeleteStep) return;
    const targetId = stepPendingDelete.id;
    const result = await onDeleteStep(targetId);
    if (result !== false) {
      setStepPendingDelete(null);
    }
  };

  return (
    <div className={styles.assignmentContainer}>
      <AssignmentHeader
        title={assignment?.title ?? 'Assignment'}
        totalStepsCount={steps.length}
        showTotalOnly={true}
        controls={
          <>
            {gradingRunsHref && (
              <Link href={gradingRunsHref} className={styles.gradingRunsLink}>
                Grading runs
              </Link>
            )}
            {gradeOverviewHref && (
              <Link
                href={gradeOverviewHref}
                className={styles.gradingRunsLink}
                title="View student grade and progress overview"
              >
                Grade Overview
              </Link>
            )}
            <TeacherAssignmentControls
              assignmentTitle={assignment?.title}
              isPublished={assignment?.visableToStudents}
              isPublishing={isPublishing}
              isEditMode={isEditMode}
              onTogglePublish={onTogglePublish}
              onToggleEditMode={onToggleEditMode}
            />
          </>
        }
      />

      <StepsSectionHeader onAddStep={onOpenCreateStep} />

      <div className={styles.stepsList}>
        {loading ? (
          <StepsLoadingState />
        ) : steps.length === 0 ? (
          <StepsEmptyState onCreateFirstStep={onOpenCreateStep} />
        ) : (
          steps.map((step) => {
            return (
              <StepCard
                key={step.id}
                step={step}
                isExpanded={expandedStepIds.has(step.id)}
                isLocked={isStepLocked(assignment, step, isEditMode)}
                allowExpandWhenLocked={true}
                isDimmed={false}
                onToggle={() => onToggleStep(step)}
                headerActions={
                  <StepGradeButton step={step} onGrade={() => onGradeStep(step)} />
                }
              >
                {isEditMode ? (
                  <StepEditForm
                    step={step}
                    draft={getEditDraft(step)}
                    error={getEditError(step.id)}
                    isSaving={savingStepId === step.id}
                    isDeleting={deletingStepId === step.id}
                    onDraftChange={(patch) => onEditDraftChange(step.id, patch)}
                    onHtmlFileUpload={(e) => onEditHtmlFileUpload(step.id, e)}
                    onCancel={() => onCancelEditStep(step.id)}
                    onSave={() => onSaveStep(step.id)}
                    onDelete={onDeleteStep ? () => handleOpenDeleteConfirm(step) : undefined}
                    graderConfigOptions={graderConfigOptions}
                    platformMaxUploadMb={platformMaxUploadMb}
                  />
                ) : (
                  <>
                    <StepInstructions step={step} />
                    <StepSubmissionArea step={step} submission={submission} />
                  </>
                )}
              </StepCard>
            );
          })
        )}

        {steps.length > 0 && <AddStepCard onAddStep={onOpenCreateStep} />}
      </div>

      {/* Create Step Modal */}
      {createStepModal}

      {/* Confirm Delete Step Modal */}
      <ConfirmDeleteStepModal
        isOpen={stepPendingDelete !== null}
        stepTitle={
          stepPendingDelete?.title ||
          (stepPendingDelete ? `Step ${stepPendingDelete.order}` : '')
        }
        isDeleting={deletingStepId === stepPendingDelete?.id}
        error={stepPendingDelete ? getEditError(stepPendingDelete.id) : null}
        onConfirm={handleConfirmDeleteStep}
        onClose={handleCloseDeleteConfirm}
      />
    </div>
  );
}
