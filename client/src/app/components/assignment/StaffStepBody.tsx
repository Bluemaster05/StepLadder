'use client';

import { GradingNotes } from '@/app/components/grading-notes';
import { isFileSubmissionType } from '@/lib/submissionFiles';
import type { BrowseSubmissionFiles } from '@/app/components/zip-browser';
import { GraderStateNotice } from './GraderStateNotice';
import { AssignmentResources } from './AssignmentResources';
import { StepInstructions } from './StepInstructions';
import { formatMinutes } from './stepTiming';
import { StepSubmissionArea } from './StepSubmissionArea';
import {
  type AttachmentsState,
  getStepSubmissionTypeName,
  gradingTypeLabel,
  isReadOnlyStep,
  stepTypeLabel,
  type StepDisplayItem,
  type StepSubmissionState,
} from './types';
import styles from './AssignmentPage.module.css';

export interface StaffStepBodyProps {
  step: StepDisplayItem;
  submission: StepSubmissionState;
  /** The step's files and links. */
  attachments: AttachmentsState;
  /** Archived courses are read-only, so test submissions are hidden. */
  readOnly?: boolean;
  onBrowseFiles?: BrowseSubmissionFiles;
  /** Where the course's teacher runs the grader check; TAs can't. */
  playgroundHref?: string;
}

/** The read-only view of a step for teachers and TAs, with their test submission tucked away. */
export function StaffStepBody({
  step,
  submission,
  attachments,
  readOnly = false,
  onBrowseFiles,
  playgroundHref,
}: StaffStepBodyProps) {
  // An ungraded step takes no submissions, so there is nothing to test
  const showTimings = !isReadOnlyStep(step);
  const showTestArea = !readOnly && showTimings;

  return (
    <>
      {!readOnly && <GraderStateNotice state={step.graderState} playgroundHref={playgroundHref} />}
      <GradingNotes format={step.gradingNotesFormat} content={step.gradingNotes} collapsed />
      <StepInstructions step={step} label="Instructions shown to students" />
      {attachments.items.length > 0 && (
        <AssignmentResources
          attachments={attachments}
          title="Files and links"
          headingId={`step-${step.id}-resources`}
          compact
        />
      )}
      <div className={styles.detailBoxes}>
        <div className={styles.detailBox}>
          <p className={styles.detailLabel}>Submission</p>
          <p className={styles.detailValue}>{stepTypeLabel(step)}</p>
          {isFileSubmissionType(getStepSubmissionTypeName(step)) && step.maxUploadMb != null && (
            <p className={styles.detailSub}>Maximum file size: {step.maxUploadMb} MB</p>
          )}
          {showTimings && step.resubmitCooldownMinutes != null && (
            <p className={styles.detailSub}>Resubmission cooldown: {formatMinutes(step.resubmitCooldownMinutes)}</p>
          )}
        </div>
        <div className={styles.detailBox}>
          <p className={styles.detailLabel}>Grading</p>
          <p className={styles.detailValue}>{gradingTypeLabel(step)}</p>
          <p className={styles.detailSub}>{step.points ?? 0} points total</p>
          {showTimings && step.gradingType?.type === 'AUTOGRADE' && step.gradingDelayMinutes != null && (
            <p className={styles.detailSub}>Grading delay: {formatMinutes(step.gradingDelayMinutes)}</p>
          )}
        </div>
      </div>
      {showTestArea && (
        <details className={styles.testStep}>
          <summary className={styles.testStepSummary}>
            <span>Test this step</span>
            <svg
              className={styles.testStepChevron}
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
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </summary>
          <div className={styles.testStepBody}>
            <StepSubmissionArea step={step} submission={submission} skipsWaits onBrowseFiles={onBrowseFiles} />
          </div>
        </details>
      )}
    </>
  );
}
