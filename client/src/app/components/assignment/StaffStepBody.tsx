'use client';

import { StepInstructions } from './StepInstructions';
import { StepSubmissionArea } from './StepSubmissionArea';
import {
  getStepSubmissionTypeName,
  gradingTypeLabel,
  stepTypeLabel,
  type StepDisplayItem,
  type StepSubmissionState,
} from './types';
import styles from './AssignmentPage.module.css';

export interface StaffStepBodyProps {
  step: StepDisplayItem;
  submission: StepSubmissionState;
}

/** The read-only view of a step for teachers and TAs, with their test submission tucked away. */
export function StaffStepBody({ step, submission }: StaffStepBodyProps) {
  const showTestArea = getStepSubmissionTypeName(step) !== 'None';

  return (
    <>
      <StepInstructions step={step} label="Instructions shown to students" />
      <div className={styles.detailBoxes}>
        <div className={styles.detailBox}>
          <p className={styles.detailLabel}>Submission</p>
          <p className={styles.detailValue}>{stepTypeLabel(step)}</p>
          {step.maxUploadMb != null && (
            <p className={styles.detailSub}>Maximum file size: {step.maxUploadMb} MB</p>
          )}
        </div>
        <div className={styles.detailBox}>
          <p className={styles.detailLabel}>Grading</p>
          <p className={styles.detailValue}>{gradingTypeLabel(step)}</p>
          <p className={styles.detailSub}>{step.points ?? 0} points total</p>
        </div>
      </div>
      {showTestArea && (
        <details className={styles.testStep}>
          <summary className={styles.testStepSummary}>Test this step</summary>
          <div className={styles.testStepBody}>
            <StepSubmissionArea step={step} submission={submission} />
          </div>
        </details>
      )}
    </>
  );
}
