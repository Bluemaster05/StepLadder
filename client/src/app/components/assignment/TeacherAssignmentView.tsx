'use client';

import { useState, type ChangeEvent, type ReactNode } from 'react';
import type { GraderConfigOption } from '@/app/components/grader-configs/types';
import EditIcon from '@mui/icons-material/Edit';
import { AssignmentHeader } from './AssignmentHeader';
import { AssignmentResources } from './AssignmentResources';
import { StaffDetailsPanel, StaffGradingPanel, StaffProgressPanel } from './AssignmentRail';
import { ConfirmDeleteStepModal } from './ConfirmDeleteStepModal';
import {
  StepsSectionHeader,
  StepsLoadingState,
  StepsEmptyState,
  AddStepCard,
} from './StepsListParts';
import { StepCard, StepEditButton, StepStatusPill } from './StepCard';
import { StepEditForm } from './StepEditForm';
import type { StepGraderBuildDto } from '@/lib/api/grader-images.api';
import { StaffStepBody } from './StaffStepBody';
import {
  assignmentCourseLabels,
  calculateTotalPoints,
  isStepLocked,
  staffAssignmentMeta,
  staffStepMeta,
  type AssignmentOverview,
  type AttachmentItem,
  type BaseAssignmentViewProps,
  type StepDisplayItem,
  type StepEditDraft,
} from './types';
import styles from './AssignmentPage.module.css';

export interface TeacherAssignmentViewProps extends BaseAssignmentViewProps {
  overview: AssignmentOverview;

  // Assignment attachments
  /** Value for the attachment file picker's `accept`. */
  attachmentAccept: string;
  onUploadAttachments: (files: File[]) => void;
  onRemoveAttachment: (attachment: AttachmentItem) => void;

  // Step editing
  isStepEditing?: (stepId: number) => boolean;
  onToggleEditStep?: (stepId: number) => void;
  isEditMode?: boolean;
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

  // Assignment settings
  onEditSettings: () => void;
  settingsModal: ReactNode;

  /** Link to this assignment's unified grader page. */
  graderHref?: string;
  /** Number of step submissions that require grading. */
  needsGradingCount?: number;
  /** Link to this assignment's grading runs, if there is one. */
  gradingRunsHref?: string;
  /** Link to this assignment's progress overview page. */
  progressOverviewHref?: string;

  /** Grader config choices for autograded steps being edited. */
  graderConfigOptions?: GraderConfigOption[];
  /** Platform-wide upload maximum in MB, for file upload steps being edited. */
  platformMaxUploadMb?: number | null;
  /** The grader image of an autograded step being edited, once loaded. */
  getGraderBuild?: (stepId: number) => StepGraderBuildDto | null;
}

export function TeacherAssignmentView({
  assignment,
  steps,
  loading,
  expandedStepIds,
  onToggleStep,
  submission,
  today,
  attachments,
  attachmentAccept,
  onUploadAttachments,
  onRemoveAttachment,
  overview,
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
  onEditSettings,
  settingsModal,
  graderHref,
  needsGradingCount = 0,
  gradingRunsHref,
  progressOverviewHref,
  graderConfigOptions,
  platformMaxUploadMb,
  getGraderBuild,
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

  const { total } = calculateTotalPoints(steps);
  const { label, title } = assignmentCourseLabels(assignment);

  return (
    <div className={styles.page}>
      <div className={styles.mainColumn}>
        <AssignmentHeader
          courseLabel={label}
          courseTitle={title}
          title={assignment?.title ?? 'Assignment'}
          meta={staffAssignmentMeta(steps.length, total, overview.studentCount)}
          actions={
            assignment && (
              <>
                <span className={styles.heroBadge}>
                  {assignment.visableToStudents ? 'Published' : 'Not published'}
                </span>
                <button
                  type="button"
                  className={styles.iconButton}
                  onClick={onEditSettings}
                  aria-label="Edit assignment settings"
                  title="Edit assignment settings"
                >
                  <EditIcon sx={{ fontSize: 18 }} />
                </button>
              </>
            )
          }
        />

        <AssignmentResources
          attachments={attachments}
          subtitle="Files for the whole assignment, such as handouts, images and starter files. Students and TAs can open and download them."
          manage={{
            accept: attachmentAccept,
            onUpload: onUploadAttachments,
            onRemove: onRemoveAttachment,
          }}
        />

        <StepsSectionHeader
          subtitle="Manage instructions, review submissions, and grade each step."
          onAddStep={onOpenCreateStep}
        />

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
                  meta={staffStepMeta(step, overview)}
                  status={
                    step.isDraft ? <StepStatusPill status={{ label: 'Draft', variant: 'active' }} /> : undefined
                  }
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
                      graderBuild={getGraderBuild?.(step.id) ?? null}
                    />
                  ) : (
                    <StaffStepBody step={step} submission={submission} />
                  )}
                </StepCard>
              );
            })
          )}

          {steps.length > 0 && <AddStepCard onAddStep={onOpenCreateStep} />}
        </div>
      </div>

      <aside className={styles.rail}>
        <StaffProgressPanel overview={overview} href={progressOverviewHref} />
        <StaffGradingPanel
          runs={overview.runs}
          steps={steps}
          graderHref={graderHref}
          gradingRunsHref={gradingRunsHref}
          needsGradingCount={needsGradingCount}
        />
        <StaffDetailsPanel
          assignment={assignment}
          today={today}
          totalPoints={total}
          stepCount={steps.length}
          onEditSettings={onEditSettings}
        />
      </aside>

      {createStepModal}
      {settingsModal}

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
