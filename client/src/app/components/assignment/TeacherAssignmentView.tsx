'use client';

import { Skeleton, useRevealClass } from '@/app/components/skeleton';
import { AppLink } from '@/app/components/app-link';
import type { ReactNode } from 'react';
import { AssignmentHeader } from './AssignmentHeader';
import { AssignmentResources } from './AssignmentResources';
import { AssignmentInstructions, type AssignmentInstructionsEditing } from './AssignmentInstructions';
import {
  StaffDetailsPanel,
  StaffGradingPanel,
  StaffProgressPanel,
  StaffSimilarityPanel,
} from './AssignmentRail';
import {
  StepsSectionHeader,
  StepsLoadingState,
  StepsEmptyState,
} from './StepsListParts';
import { StepCard, StepEditButton, StepStatusPill } from './StepCard';
import { GRADER_STATE_LABELS } from '@/app/components/grader-configs/types';
import { PLAYGROUND_PATH } from '@/app/components/playground/types';
import { StaffStepBody } from './StaffStepBody';
import {
  assignmentCourseLabels,
  calculateTotalPoints,
  isAssignmentClosed,
  isStepLocked,
  missingPartsOfStep,
  opensAt,
  staffAssignmentMeta,
  staffStepMeta,
  type AssignmentOverview,
  type AttachmentItem,
  type BaseAssignmentViewProps,
  type StepDisplayItem,
} from './types';
import styles from './AssignmentPage.module.css';
import { LoadError } from '@/app/components/load-error';

export interface TeacherAssignmentViewProps extends BaseAssignmentViewProps {
  overview: AssignmentOverview;

  // Assignment attachments
  /** Value for the attachment file picker's `accept`. */
  attachmentAccept: string;
  onUploadAttachments: (files: File[]) => void;
  onAddAttachmentLink: (link: { url: string; title?: string }) => Promise<boolean>;
  onRemoveAttachment: (attachment: AttachmentItem) => void;

  /** Editing the assignment's overview in place. */
  instructionsEditing: AssignmentInstructionsEditing;

  // Creating and editing steps both happen in the step editor modal
  onOpenCreateStep: () => void;
  onOpenStepEditor: (step: StepDisplayItem) => void;
  /** The step editor, plus the delete confirmation it opens. */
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
  /** Link to this assignment's live grading page. */
  liveGradingHref?: string;
  /** Link to this assignment's progress overview page. */
  progressOverviewHref?: string;
  /** Link to this assignment's similarity page. */
  similarityHref?: string;
  /** Similarity flags waiting for review; undefined while loading, null if it couldn't be loaded. */
  similarityOpenCount?: number | null;
  analyticsHref?: string;
}

export function TeacherAssignmentView({
  assignment,
  steps,
  loading,
  loadError,
  onRetry,
  expandedStepIds,
  onToggleStep,
  submission,
  today,
  attachments,
  stepAttachments,
  onBrowseFiles,
  attachmentAccept,
  onUploadAttachments,
  onAddAttachmentLink,
  onRemoveAttachment,
  instructionsEditing,
  overview,
  onOpenCreateStep,
  onOpenStepEditor,
  createStepModal,
  onEditSettings,
  settingsModal,
  graderHref,
  needsGradingCount = 0,
  gradingRunsHref,
  liveGradingHref,
  progressOverviewHref,
  similarityHref,
  similarityOpenCount,
  analyticsHref,
}: TeacherAssignmentViewProps) {
  // Loading again, e.g. after saving a step, keeps what is on screen
  const isFirstLoad = loading && steps.length === 0;
  const reveal = useRevealClass(isFirstLoad);
  const { total } = calculateTotalPoints(steps);
  const { label, title } = assignmentCourseLabels(assignment);
  const archived = Boolean(assignment?.course?.archivedAt);

  return (
    <div className={styles.page}>
      <div className={styles.mainColumn}>
        <AssignmentHeader
          courseLabel={label}
          courseTitle={title}
          isLoading={isFirstLoad}
          title={assignment?.title ?? (isFirstLoad ? '' : 'Assignment')}
          meta={
            isFirstLoad || overview.isLoading
              ? undefined
              : staffAssignmentMeta(steps.length, total, overview.studentCount)
          }
          actions={
            isFirstLoad ? (
              ['86px', '88px', '96px'].map((width) => <Skeleton key={width} variant="block" width={width} height="32px" />)
            ) : assignment && (
              <>
                {archived && <span className={styles.heroBadge}>Archived</span>}
                <span
                  className={`${styles.heroBadge} ${
                    assignment.visableToStudents && !opensAt(assignment) ? styles.heroBadgePublished : ''
                  }`}
                >
                  {!assignment.visableToStudents ? 'Draft' : opensAt(assignment) ? 'Scheduled' : 'Published'}
                </span>
                {isAssignmentClosed(assignment) && <span className={styles.heroBadge}>Closed</span>}
                {analyticsHref && (
                  <AppLink href={analyticsHref} className={styles.secondaryButton}>
                    Analytics
                  </AppLink>
                )}
                {!archived && (
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={onEditSettings}
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
                      <path d="m15 5 4 4" />
                    </svg>
                    Settings
                  </button>
                )}
              </>
            )
          }
        />

        {archived && (
          <p className={styles.archivedNotice} role="status">
            This course is archived and read-only. Unarchive the course to edit this assignment.
          </p>
        )}

        <AssignmentInstructions
          format={assignment?.instructionsFormat}
          content={assignment?.instructions}
          editing={archived ? undefined : instructionsEditing}
          loading={isFirstLoad}
        />

        {(!archived || attachments.loading || attachments.items.length > 0 || attachments.error) && (
          <AssignmentResources
            attachments={attachments}
            subtitle={archived ? undefined : 'Visible to students and TAs.'}
            manage={
              archived
                ? undefined
                : {
                    accept: attachmentAccept,
                    onUpload: onUploadAttachments,
                    onAddLink: onAddAttachmentLink,
                    onRemove: onRemoveAttachment,
                  }
            }
          />
        )}

        <StepsSectionHeader onAddStep={archived ? undefined : onOpenCreateStep} />

        <div className={`${styles.stepsList} ${reveal}`}>
          {isFirstLoad ? (
            <StepsLoadingState />
          ) : loadError ? (
            <LoadError message={loadError} onRetry={onRetry} />
          ) : steps.length === 0 ? (
            <StepsEmptyState onCreateFirstStep={archived ? undefined : onOpenCreateStep} />
          ) : (
            steps.map((step) => {
              const toFinish = step.isDraft ? missingPartsOfStep(step).length : 0;
              return (
                <StepCard
                  key={step.id}
                  step={step}
                  isExpanded={expandedStepIds.has(step.id)}
                  isLocked={isStepLocked(assignment, step)}
                  allowExpandWhenLocked={true}
                  isDimmed={false}
                  onToggle={() => onToggleStep(step)}
                  meta={staffStepMeta(step, overview)}
                  isDraft={Boolean(step.isDraft)}
                  status={
                    <>
                      {step.graderState && step.graderState !== 'READY' && !archived && (
                        <StepStatusPill
                          status={{
                            label: GRADER_STATE_LABELS[step.graderState],
                            variant: step.graderState === 'WAITING' ? 'error' : 'active',
                          }}
                        />
                      )}
                      {step.isDraft && (
                        <StepStatusPill
                          status={{
                            label: toFinish > 0 ? `Draft · ${toFinish} to finish` : 'Draft · ready to publish',
                            variant: toFinish > 0 ? 'plain' : 'active',
                          }}
                        />
                      )}
                    </>
                  }
                  headerActions={
                    archived ? undefined : (
                      <StepEditButton step={step} onEdit={() => onOpenStepEditor(step)} />
                    )
                  }
                >
                  <StaffStepBody
                    step={step}
                    submission={submission}
                    attachments={stepAttachments(step.id)}
                    readOnly={archived}
                    onBrowseFiles={onBrowseFiles}
                    playgroundHref={PLAYGROUND_PATH}
                  />
                </StepCard>
              );
            })
          )}
        </div>
      </div>

      <aside className={styles.rail}>
        <StaffProgressPanel overview={overview} href={progressOverviewHref} />
        <StaffGradingPanel
          loading={overview.isLoading}
          runs={overview.runs}
          steps={steps}
          graderHref={graderHref}
          gradingRunsHref={gradingRunsHref}
          liveGradingHref={liveGradingHref}
          needsGradingCount={needsGradingCount}
        />
        {similarityHref && <StaffSimilarityPanel href={similarityHref} openCount={similarityOpenCount} />}
        <StaffDetailsPanel
          loading={isFirstLoad}
          assignment={assignment}
          today={today}
          totalPoints={total}
          stepCount={steps.length}
        />
      </aside>

      {!archived && createStepModal}
      {!archived && settingsModal}

    </div>
  );
}
