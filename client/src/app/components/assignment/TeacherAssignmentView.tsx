'use client';

import { useState, type ChangeEvent, type ReactNode } from 'react';
import Link from 'next/link';
import type { GraderConfigOption } from '@/app/components/grader-configs/types';
import { styled } from '@mui/material/styles';
import Badge, { badgeClasses } from '@mui/material/Badge';
import EditNoteIcon from '@mui/icons-material/EditNote';
import DirectionsRunIcon from '@mui/icons-material/DirectionsRun';
import LeaderboardIcon from '@mui/icons-material/Leaderboard';
import { AssignmentHeader } from './AssignmentHeader';
import { ConfirmDeleteStepModal } from './ConfirmDeleteStepModal';
import {
  StepsSectionHeader,
  StepsLoadingState,
  StepsEmptyState,
  AddStepCard,
} from './StepsListParts';
import { StepCard, StepEditButton } from './StepCard';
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

const CartBadge = styled(Badge)`
  & .${badgeClasses.badge} {
    top: -12px;
    right: -6px;
  }
`;

export interface TeacherAssignmentViewProps extends BaseAssignmentViewProps {
  // Publishing
  isPublishing: boolean;
  onTogglePublish: () => void;

  // Step editing
  isStepEditing?: (stepId: number) => boolean;
  onToggleEditStep?: (stepId: number) => void;
  isEditMode?: boolean;
  onToggleEditMode?: () => void;
  getEditDraft: (step: StepDisplayItem) => StepEditDraft;
  getEditError: (stepId: number) => string | null;
  savingStepId: number | null;
  onEditDraftChange: (stepId: number, patch: Partial<StepEditDraft>) => void;
  onEditHtmlFileUpload: (stepId: number, e: ChangeEvent<HTMLInputElement>) => void;
  onCancelEditStep: (stepId: number) => void;
  onSaveStep: (stepId: number) => void;
  onPublishStep?: (stepId: number) => void;
  onSaveDraftStep?: (stepId: number) => void;
  onDeleteStep?: (stepId: number) => Promise<boolean> | void;
  deletingStepId?: number | null;

  // Step creation
  onOpenCreateStep: () => void;
  createStepModal: ReactNode;

  /** Link to this assignment's unified grader page. */
  graderHref?: string;

  /** Number of step submissions that require grading. */
  needsGradingCount?: number;

  /** Link to this assignment's grading runs, if there is one. */
  gradingRunsHref?: string;

  /** Link to this assignment's progress overview page. */
  gradeOverviewHref?: string;
  progressOverviewHref?: string;

  onGradeStep?: (step: StepDisplayItem) => void;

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
  isStepEditing,
  onToggleEditStep,
  isEditMode = false,
  getEditDraft,
  getEditError,
  savingStepId,
  onEditDraftChange,
  onEditHtmlFileUpload,
  onCancelEditStep,
  onSaveStep,
  onPublishStep,
  onSaveDraftStep,
  onDeleteStep,
  deletingStepId,
  onOpenCreateStep,
  createStepModal,
  graderHref,
  needsGradingCount = 0,
  gradingRunsHref,
  gradeOverviewHref,
  progressOverviewHref,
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

  const effectiveProgressOverviewHref = progressOverviewHref || gradeOverviewHref;

  return (
    <div className={styles.assignmentContainer}>
      <AssignmentHeader
        title={assignment?.title ?? 'Assignment'}
        controls={
          <div className={styles.teacherControls}>
            {graderHref && (
              <Link
                href={graderHref}
                className={styles.actionIconButton}
                title={
                  needsGradingCount > 0
                    ? `Grader (${needsGradingCount} require grading)`
                    : 'Grader'
                }
                aria-label={
                  needsGradingCount > 0
                    ? `Grader, ${needsGradingCount} require grading`
                    : 'Grader'
                }
              >
                <EditNoteIcon sx={{ fontSize: 20 }} />
                <CartBadge
                  badgeContent={needsGradingCount}
                  color="primary"
                  overlap="circular"
                />
              </Link>
            )}
            {gradingRunsHref && (
              <Link
                href={gradingRunsHref}
                className={styles.actionIconButton}
                title="Grading runs"
                aria-label="Grading runs"
              >
                <DirectionsRunIcon sx={{ fontSize: 20 }} />
              </Link>
            )}
            {effectiveProgressOverviewHref && (
              <Link
                href={effectiveProgressOverviewHref}
                className={styles.actionIconButton}
                title="Progress overview"
                aria-label="Progress overview"
              >
                <LeaderboardIcon sx={{ fontSize: 20 }} />
              </Link>
            )}
          </div>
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
            const isEditing = isStepEditing ? isStepEditing(step.id) : isEditMode;
            return (
              <StepCard
                key={step.id}
                step={step}
                isExpanded={expandedStepIds.has(step.id)}
                isLocked={isStepLocked(assignment, step, isEditing)}
                allowExpandWhenLocked={true}
                isDimmed={false}
                onToggle={() => onToggleStep(step)}
                headerActions={
                  onToggleEditStep ? (
                    <StepEditButton
                      step={step}
                      isEditing={isEditing}
                      onEdit={() => onToggleEditStep(step.id)}
                    />
                  ) : null
                }
              >
                {isEditing ? (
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
                    onPublish={onPublishStep ? () => onPublishStep(step.id) : undefined}
                    onSaveDraft={onSaveDraftStep ? () => onSaveDraftStep(step.id) : undefined}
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
