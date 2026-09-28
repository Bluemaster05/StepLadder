'use client';

import { RichTextEditor } from '@/app/components/rich-text';
import { PlainTextEditor } from '@/app/components/plain-text';
import {
  getStepSubmissionTypeName,
  type StepDisplayItem,
  type StepSubmissionState,
} from './types';
import styles from '@/app/(app)/assignments/[id]/assignment.module.css';

export interface StepSubmissionAreaProps {
  step: StepDisplayItem;
  submission: StepSubmissionState;
  onCompleteStep?: (step: StepDisplayItem) => void;
  isCompleting?: boolean;
}

export function StepSubmissionArea({
  step,
  submission,
  onCompleteStep,
  isCompleting = false,
}: StepSubmissionAreaProps) {
  const {
    feedbacks,
    richTextSubmissions,
    plainTextSubmissions,
    codeFiles,
    submittingStepId,
    onRichTextChange,
    onPlainTextChange,
    onFileSelect,
    onSubmitRichText,
    onSubmitPlainText,
    onSubmitFile,
  } = submission;

  const subType = getStepSubmissionTypeName(step);

  if (subType === 'None') {
    return (
      <div className={styles.submissionArea}>
        {feedbacks[step.id] && (
          <div
            className={`${styles.feedbackAlert} ${
              feedbacks[step.id].success
                ? styles.feedbackAlertSuccess
                : styles.feedbackAlertError
            }`}
            role="alert"
          >
            {feedbacks[step.id].message}
          </div>
        )}
        <div className={styles.noSubmissionNotice}>
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <span>
            No submission required for this step. Review instructions above and proceed to your next step.
          </span>
        </div>
        {onCompleteStep && (
          <div className={styles.noSubmissionFooter}>
            <button
              type="button"
              className={styles.continueBtn}
              onClick={() => onCompleteStep(step)}
              disabled={isCompleting}
            >
              <span>{isCompleting ? 'Marking Complete...' : 'Mark Complete and Continue'}</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={styles.submissionArea}>
      <h3 className={styles.submissionAreaTitle}>Submit Solution</h3>

      {feedbacks[step.id] && (
        <div
          className={`${styles.feedbackAlert} ${feedbacks[step.id].success
              ? styles.feedbackAlertSuccess
              : styles.feedbackAlertError
            }`}
          role="alert"
        >
          {feedbacks[step.id].message}
        </div>
      )}

      {subType === 'RichText' && (
        <div className={styles.richTextSubmitWrapper}>
          <RichTextEditor
            initialContent={richTextSubmissions[step.id]}
            onChange={(json) =>
              onRichTextChange(step.id, json)
            }
            placeholder="Type or format your rich text answer here..."
            minHeight="140px"
            maxHeight="280px"
          />
          <div className={styles.richTextSubmitFooter}>
            <div className={styles.attemptsInfoRow}>
              <span>
                {step.max_attempts != null
                  ? `Max attempts: ${step.max_attempts}`
                  : 'Unlimited attempts'}
              </span>
              {step.points !== undefined && (
                <span>Worth: {step.points} points</span>
              )}
            </div>

            {step.gradingType?.type !== 'NONE' ? (
              <div className={styles.submissionButtons}>
                {step.gradingType?.type === 'AUTOGRADE' && (
                  <button
                    type="button"
                    className={styles.testSolutionBtn}
                    onClick={() => onSubmitRichText(step, true)}
                    disabled={
                      submittingStepId === step.id ||
                      !richTextSubmissions[step.id] ||
                      !richTextSubmissions[step.id].content ||
                      richTextSubmissions[step.id].content!.length === 0
                    }
                  >
                    {submittingStepId === step.id
                      ? 'Running...'
                      : 'Run Test'}
                  </button>
                )}
                <button
                  type="button"
                  className={
                    step.gradingType?.type === 'CHECKOFF'
                      ? styles.checkoffRequestBtn
                      : styles.submitSolutionBtn
                  }
                  onClick={() => onSubmitRichText(step, false)}
                  disabled={
                    submittingStepId === step.id ||
                    !richTextSubmissions[step.id] ||
                    !richTextSubmissions[step.id].content ||
                    richTextSubmissions[step.id].content!.length === 0
                  }
                >
                  {submittingStepId === step.id
                    ? 'Submitting...'
                    : step.gradingType?.type === 'CHECKOFF'
                      ? 'Request Checkoff'
                      : 'Submit Rich Text'}
                </button>
              </div>
            ) : (
              <span className={styles.notGradedNotice}>
                This step is not graded.
              </span>
            )}
          </div>
        </div>
      )}

      {subType === 'PlainText' && (
        <div className={styles.plainTextSubmitWrapper}>
          <PlainTextEditor
            value={plainTextSubmissions[step.id] ?? ''}
            onChange={(text) =>
              onPlainTextChange(step.id, text)
            }
            placeholder="Type your plain text answer here..."
            minHeight="140px"
            maxHeight="280px"
          />
          <div className={styles.plainTextSubmitFooter}>
            <div className={styles.attemptsInfoRow}>
              <span>
                {step.max_attempts != null
                  ? `Max attempts: ${step.max_attempts}`
                  : 'Unlimited attempts'}
              </span>
              {step.points !== undefined && (
                <span>Worth: {step.points} points</span>
              )}
            </div>

            {step.gradingType?.type !== 'NONE' ? (
              <div className={styles.submissionButtons}>
                {step.gradingType?.type === 'AUTOGRADE' && (
                  <button
                    type="button"
                    className={styles.testSolutionBtn}
                    onClick={() => onSubmitPlainText(step, true)}
                    disabled={
                      submittingStepId === step.id ||
                      !plainTextSubmissions[step.id]?.trim()
                    }
                  >
                    {submittingStepId === step.id
                      ? 'Running...'
                      : 'Run Test'}
                  </button>
                )}
                <button
                  type="button"
                  className={
                    step.gradingType?.type === 'CHECKOFF'
                      ? styles.checkoffRequestBtn
                      : styles.submitSolutionBtn
                  }
                  onClick={() => onSubmitPlainText(step, false)}
                  disabled={
                    submittingStepId === step.id ||
                    !plainTextSubmissions[step.id]?.trim()
                  }
                >
                  {submittingStepId === step.id
                    ? 'Submitting...'
                    : step.gradingType?.type === 'CHECKOFF'
                      ? 'Request Checkoff'
                      : 'Submit Plain Text'}
                </button>
              </div>
            ) : (
              <span className={styles.notGradedNotice}>
                This step is not graded.
              </span>
            )}
          </div>
        </div>
      )}

      {subType === 'FileUpload' && (
        <>
          <div className={styles.uploadRow}>
            <div className={styles.fileInputGroup}>
              <label className={styles.fileInputLabel}>
                <input
                  type="file"
                  accept=".zip,application/zip,application/x-zip-compressed"
                  className={styles.fileInputHidden}
                  onChange={(e) =>
                    onFileSelect(
                      step.id,
                      e.target.files && e.target.files[0]
                        ? e.target.files[0]
                        : null,
                    )
                  }
                  disabled={submittingStepId === step.id}
                />
                <span className={styles.fileSelectButton}>
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="17 8 12 3 7 8" />
                    <line x1="12" y1="3" x2="12" y2="15" />
                  </svg>
                  <span>
                    {codeFiles[step.id]
                      ? codeFiles[step.id]!.name
                      : 'Choose code file...'}
                  </span>
                </span>
              </label>

              {codeFiles[step.id] && (
                <button
                  type="button"
                  className={styles.clearFileBtn}
                  onClick={() => onFileSelect(step.id, null)}
                  title="Remove selected file"
                  aria-label="Remove selected file"
                >
                  ✕
                </button>
              )}
            </div>

            {step.gradingType?.type !== 'NONE' && (
              <div className={styles.submissionButtons}>
                {step.gradingType?.type === 'AUTOGRADE' && (
                  <button
                    type="button"
                    className={styles.testSolutionBtn}
                    onClick={() => onSubmitFile(step, true)}
                    disabled={
                      submittingStepId === step.id || !codeFiles[step.id]
                    }
                  >
                    {submittingStepId === step.id
                      ? 'Running...'
                      : 'Run Test'}
                  </button>
                )}

                <button
                  type="button"
                  className={
                    step.gradingType?.type === 'CHECKOFF'
                      ? styles.checkoffRequestBtn
                      : styles.submitSolutionBtn
                  }
                  onClick={() => onSubmitFile(step, false)}
                  disabled={
                    submittingStepId === step.id || !codeFiles[step.id]
                  }
                >
                  {submittingStepId === step.id
                    ? 'Submitting...'
                    : step.gradingType?.type === 'CHECKOFF'
                      ? 'Request Checkoff'
                      : 'Submit Solution'}
                </button>
              </div>
            )}
          </div>

          <div className={styles.attemptsInfoRow}>
            <span>
              {step.max_attempts != null
                ? `Max attempts: ${step.max_attempts}`
                : 'Unlimited attempts'}
            </span>
            {step.points !== undefined && (
              <span>Worth: {step.points} points</span>
            )}
            {step.gradingType?.type === 'NONE' && (
              <span className={styles.notGradedNotice}>
                This step is not graded.
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
}
