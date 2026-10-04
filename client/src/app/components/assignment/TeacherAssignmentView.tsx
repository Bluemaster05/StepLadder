'use client';

import type { ChangeEvent, ReactNode } from 'react';
import Link from 'next/link';
import type { GraderConfigOption } from '@/app/components/grader-configs/types';
import { AssignmentHeader } from './AssignmentHeader';
import { TeacherAssignmentControls } from './TeacherAssignmentControls';
import {
  StepsSectionHeader,
  StepsLoadingState,
  StepsEmptyState,
  AddStepCard,
} from './StepsListParts';
import { StepCard, StepGradeButton, StepEditButton } from './StepCard';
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
  editingStepId: number | null;
  editDraft: StepEditDraft;
  editError: string | null;
  savingStepId: number | null;
  onToggleEditMode: () => void;
  onStartEditStep: (step: StepDisplayItem) => void;
  onEditDraftChange: (patch: Partial<StepEditDraft>) => void;
  onEditHtmlFileUpload: (e: ChangeEvent<HTMLInputElement>) => void;
  onCancelEditStep: () => void;
  onSaveStep: (stepId: number) => void;

  // Step creation
  onOpenCreateStep: () => void;
  createStepModal: ReactNode;

  /** Link to this assignment's grading runs, if there is one. */
  gradingRunsHref?: string;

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
  editingStepId,
  editDraft,
  editError,
  savingStepId,
  onToggleEditMode,
  onStartEditStep,
  onEditDraftChange,
  onEditHtmlFileUpload,
  onCancelEditStep,
  onSaveStep,
  onOpenCreateStep,
  createStepModal,
  gradingRunsHref,
  graderConfigOptions,
  platformMaxUploadMb,
}: TeacherAssignmentViewProps) {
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
            const isEditingThisStep = isEditMode && editingStepId === step.id;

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
                  <>
                    <StepGradeButton step={step} onGrade={() => onGradeStep(step)} />
                    {isEditMode && !isEditingThisStep && (
                      <StepEditButton step={step} onEdit={() => onStartEditStep(step)} />
                    )}
                  </>
                }
              >
                {isEditingThisStep ? (
                  <StepEditForm
                    step={step}
                    draft={editDraft}
                    error={editError}
                    isSaving={savingStepId === step.id}
                    onDraftChange={onEditDraftChange}
                    onHtmlFileUpload={onEditHtmlFileUpload}
                    onCancel={onCancelEditStep}
                    onSave={() => onSaveStep(step.id)}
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
    </div>
  );
}
