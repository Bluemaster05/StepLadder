'use client';

import { useState, useEffect, type ReactNode } from 'react';
import { RichTextEditor } from '@/app/components/rich-text';
import { PlainTextEditor } from '@/app/components/plain-text';
import {
  getLatestAttempt,
  getStepSubmissionTypeName,
  timelineFromAttempt,
  type StepAttemptItem,
  type StepDisplayItem,
  type StepSubmissionState,
} from './types';
import { PastSubmissionModal, formatSubmissionDate } from './PastSubmissionModal';
import {
  GRADING_STATUS_LABELS,
  GradingTimelineDetails,
  computeGradingTimings,
  formatDuration,
  formatStatusDuration,
  isAutogradeActive,
  useNow,
} from '@/app/components/grading-status';
import styles from '@/app/(app)/assignments/[id]/assignment.module.css';

export interface StepSubmissionAreaProps {
  step: StepDisplayItem;
  submission: StepSubmissionState;
  onCompleteStep?: (step: StepDisplayItem) => void;
  isCompleting?: boolean;
  hasNextStep?: boolean;
}

function withFullStop(text: string): string {
  return /[.!?]$/.test(text.trim()) ? text : `${text}.`;
}

export function StepSubmissionArea({
  step,
  submission,
  onCompleteStep,
  isCompleting = false,
  hasNextStep = true,
}: StepSubmissionAreaProps) {
  const {
    feedbacks,
    gradingTimelines,
    gradingClockOffsetMs,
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

  const [selectedAttempt, setSelectedAttempt] = useState<StepAttemptItem | null>(null);
  const [isReattempting, setIsReattempting] = useState(false);

  const subType = getStepSubmissionTypeName(step);

  const statusFromProgress = step.submissionStatus ?? 'IN_PROGRESS';
  const isAwaitingGrading = statusFromProgress === 'SUBMITTED_FOR_REVIEW';
  const activeStatus = isAwaitingGrading
    ? 'SUBMITTED_FOR_REVIEW'
    : isReattempting
    ? 'IN_PROGRESS'
    : statusFromProgress;

  const maxAttempts = step.max_attempts;
  const attemptsCount = step.attempts?.length ?? step.attemptsMade ?? 0;
  const canReattempt = maxAttempts == null || attemptsCount < maxAttempts;
  const attemptsLeft =
    maxAttempts != null ? Math.max(0, maxAttempts - attemptsCount) : null;

  const resolvedMinScore =
    step.min_score ?? (step as unknown as { minScore?: number | null }).minScore ?? null;
  // Polled status is fresher than step progress while a job is running
  const timelineFor = (attempt: StepAttemptItem) =>
    gradingTimelines[attempt.id] ?? timelineFromAttempt(attempt);
  const latestAttempt = getLatestAttempt(step);
  const latestTimeline = latestAttempt ? timelineFor(latestAttempt) : null;
  const isAutograding = isAutogradeActive(latestTimeline?.status);
  const latestFailed = latestTimeline?.status === 'ERROR' && !isReattempting;

  // A failed attempt reopens the step, unless that was the last attempt
  const showEditor = activeStatus === 'IN_PROGRESS' && !(latestFailed && !canReattempt);

  const badgeVariant = latestFailed
    ? 'error'
    : activeStatus === 'GRADED'
    ? 'graded'
    : activeStatus === 'SUBMITTED_FOR_REVIEW'
    ? 'submitted'
    : 'inProgress';
  const badgeLabel = latestFailed
    ? GRADING_STATUS_LABELS.ERROR
    : activeStatus === 'GRADED'
    ? 'Graded'
    : activeStatus === 'SUBMITTED_FOR_REVIEW'
    ? isAutograding && latestTimeline
      ? GRADING_STATUS_LABELS[latestTimeline.status]
      : 'Submitted for grading'
    : 'In progress';

  // Live timer in the pill, plus one line of detail underneath when there's something to explain
  const now = useNow(isAutograding || latestTimeline?.status === 'AWAITING_REVIEW');
  const nowMs = now + gradingClockOffsetMs;
  const pillDuration =
    latestTimeline && badgeVariant !== 'inProgress'
      ? formatStatusDuration(latestTimeline, nowMs)
      : null;

  let pillDetail: ReactNode = null;
  if (latestFailed && latestTimeline) {
    pillDetail = (
      <>
        <span className={styles.statusDetailError}>
          {withFullStop(latestTimeline.errorReason ?? 'Grading failed')}
        </span>{' '}
        {canReattempt
          ? 'This attempt was not scored. You can submit again, or ask your instructor to re-run grading.'
          : 'This attempt was not scored and you have no attempts left. Ask your instructor to re-run grading.'}
      </>
    );
  } else if (isAutograding && latestTimeline) {
    const timings = computeGradingTimings(latestTimeline, nowMs);
    pillDetail =
      `Submitted ${formatDuration(timings.sinceSubmissionMs)} ago` +
      (latestTimeline.status === 'RUNNING' && timings.queueWaitMs != null
        ? ` · waited ${formatDuration(timings.queueWaitMs)} in queue`
        : '') +
      ' · updates automatically';
  }

  const hasReachedMaxAttempts =
    maxAttempts != null && attemptsCount >= maxAttempts;
  const meetsMinScore =
    step.grade !== null &&
    step.grade !== undefined &&
    (resolvedMinScore != null && resolvedMinScore > 0
      ? step.grade >= resolvedMinScore
      : true);

  const hasPassingCondition =
    resolvedMinScore != null && resolvedMinScore > 0
      ? meetsMinScore || hasReachedMaxAttempts
      : true;

  const canContinue =
    hasPassingCondition &&
    (step.isComplete ||
      ((activeStatus === 'GRADED' || (step.grade !== null && step.grade !== undefined)) &&
        hasPassingCondition));

  // const showEditor = activeStatus === 'IN_PROGRESS';

  useEffect(() => {
    if (statusFromProgress !== 'GRADED') {
      setIsReattempting(false);
    }
  }, [statusFromProgress]);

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
      <div className={styles.sectionHeaderRow}>
        <span className={styles.sectionHeaderText}>Submission Status</span>
        <div className={styles.sectionHeaderDivider} />
      </div>

      <div className={styles.statusBadgeRow}>
        <div
          className={`${styles.statusBadge} ${
            badgeVariant === 'error'
              ? styles.statusBadgeError
              : badgeVariant === 'graded'
              ? styles.statusBadgeGraded
              : badgeVariant === 'submitted'
              ? styles.statusBadgeSubmitted
              : styles.statusBadgeInProgress
          }`}
        >
          <span
            className={`${styles.statusDot} ${
              badgeVariant === 'error'
                ? styles.statusDotError
                : badgeVariant === 'graded'
                ? styles.statusDotGraded
                : badgeVariant === 'submitted'
                ? styles.statusDotSubmitted
                : styles.statusDotInProgress
            } ${isAutograding ? styles.statusDotPulse : ''}`}
          />
          <span aria-live="polite">{badgeLabel}</span>
          {pillDuration && <span className={styles.statusBadgeMeta}>{pillDuration}</span>}
        </div>
      </div>

      {pillDetail && <p className={styles.statusDetail}>{pillDetail}</p>}

      {activeStatus === 'GRADED' && (
        <div className={styles.reattemptArea}>
          {canReattempt ? (
            <>
              <button
                type="button"
                className={styles.reattemptBtn}
                onClick={() => setIsReattempting(true)}
              >
                Re-attempt step
              </button>
              <span className={styles.attemptsLeftText}>
                {attemptsLeft != null
                  ? `${attemptsLeft}/${maxAttempts} attempts left`
                  : 'Unlimited attempts'}
              </span>
            </>
          ) : (
            <span className={styles.attemptsLeftText}>
              {maxAttempts != null ? `0/${maxAttempts} attempts left` : ''}
            </span>
          )}
        </div>
      )}

      {activeStatus === 'SUBMITTED_FOR_REVIEW' && !isAutograding && (
        <div className={styles.waitingReviewNotice}>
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
            <polyline points="12 6 12 12 16 14" />
          </svg>
          <span>Your submission has been received and is awaiting grading.</span>
        </div>
      )}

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

      {showEditor && (
        <>
          {subType === 'RichText' && (
            <div className={styles.richTextSubmitWrapper}>
              <RichTextEditor
                initialContent={richTextSubmissions[step.id]}
                onChange={(json) => onRichTextChange(step.id, json)}
                placeholder="Type or format your rich text answer here..."
                minHeight="140px"
                maxHeight="280px"
              />
              <div className={styles.richTextSubmitFooter}>
                <div className={styles.attemptsInfoRow}>
                  <span>
                    {attemptsLeft != null
                      ? `${attemptsLeft}/${maxAttempts} attempts left`
                      : step.max_attempts != null
                      ? `Max attempts: ${step.max_attempts}`
                      : 'Unlimited attempts'}
                  </span>
                  {step.points !== undefined && (
                    <span>Worth: {step.points} points</span>
                  )}
                </div>

                {step.gradingType?.type !== 'NONE' ? (
                  <div className={styles.submissionButtons}>
                    {isReattempting && (
                      <button
                        type="button"
                        className={styles.cancelReattemptBtn}
                        onClick={() => setIsReattempting(false)}
                      >
                        Cancel
                      </button>
                    )}
                    <button
                      type="button"
                      className={
                        step.gradingType?.type === 'CHECKOFF'
                          ? styles.checkoffRequestBtn
                          : styles.submitSolutionBtn
                      }
                      onClick={() => onSubmitRichText(step)}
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
                  <span className={styles.notGradedNotice}>This step is not graded.</span>
                )}
              </div>
            </div>
          )}

          {subType === 'PlainText' && (
            <div className={styles.plainTextSubmitWrapper}>
              <PlainTextEditor
                value={plainTextSubmissions[step.id] ?? ''}
                onChange={(text) => onPlainTextChange(step.id, text)}
                placeholder="Type your plain text answer here..."
                minHeight="140px"
                maxHeight="280px"
              />
              <div className={styles.plainTextSubmitFooter}>
                <div className={styles.attemptsInfoRow}>
                  <span>
                    {attemptsLeft != null
                      ? `${attemptsLeft}/${maxAttempts} attempts left`
                      : step.max_attempts != null
                      ? `Max attempts: ${step.max_attempts}`
                      : 'Unlimited attempts'}
                  </span>
                  {step.points !== undefined && (
                    <span>Worth: {step.points} points</span>
                  )}
                </div>

                {step.gradingType?.type !== 'NONE' ? (
                  <div className={styles.submissionButtons}>
                    {isReattempting && (
                      <button
                        type="button"
                        className={styles.cancelReattemptBtn}
                        onClick={() => setIsReattempting(false)}
                      >
                        Cancel
                      </button>
                    )}
                    <button
                      type="button"
                      className={
                        step.gradingType?.type === 'CHECKOFF'
                          ? styles.checkoffRequestBtn
                          : styles.submitSolutionBtn
                      }
                      onClick={() => onSubmitPlainText(step)}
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
                  <span className={styles.notGradedNotice}>This step is not graded.</span>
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
                    {isReattempting && (
                      <button
                        type="button"
                        className={styles.cancelReattemptBtn}
                        onClick={() => setIsReattempting(false)}
                      >
                        Cancel
                      </button>
                    )}
                    <button
                      type="button"
                      className={
                        step.gradingType?.type === 'CHECKOFF'
                          ? styles.checkoffRequestBtn
                          : styles.submitSolutionBtn
                      }
                      onClick={() => onSubmitFile(step)}
                      disabled={submittingStepId === step.id || !codeFiles[step.id]}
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
                  {attemptsLeft != null
                    ? `${attemptsLeft}/${maxAttempts} attempts left`
                    : step.max_attempts != null
                    ? `Max attempts: ${step.max_attempts}`
                    : 'Unlimited attempts'}
                </span>
                {step.maxUploadMb != null && (
                  <span>Zip file, up to {step.maxUploadMb} MB</span>
                )}
                {step.points !== undefined && (
                  <span>Worth: {step.points} points</span>
                )}
                {step.gradingType?.type === 'NONE' && (
                  <span className={styles.notGradedNotice}>This step is not graded.</span>
                )}
              </div>
            </>
          )}
        </>
      )}

      {step.attempts && step.attempts.length > 0 && (
        <div className={styles.attemptsListSection}>
          {[...step.attempts]
            .sort((a, b) => b.attemptNumber - a.attemptNumber)
            .map((attempt) => {
              const attemptTimeline = timelineFor(attempt);
              const isAutogradedAttempt = attemptTimeline.queuedAt !== null;
              return (
              <div key={attempt.id} className={styles.attemptCardWrapper}>
              <h4 className={styles.attemptCardTitle}>Attempt {attempt.attemptNumber}</h4>
              <div className={styles.attemptCardTable}>
                <div className={styles.attemptTableRow}>
                  <div className={styles.attemptTableLabel}>Status</div>
                  <div className={styles.attemptTableValue}>
                    {GRADING_STATUS_LABELS[attemptTimeline.status]}
                  </div>
                </div>
                {isAutogradedAttempt && (
                  <div className={styles.attemptTableRow}>
                    <div className={styles.attemptTableLabel}>Autograding</div>
                    <div className={styles.attemptTableValue}>
                      <GradingTimelineDetails
                        timeline={attemptTimeline}
                        clockOffsetMs={gradingClockOffsetMs}
                        audience="student"
                        compact
                      />
                    </div>
                  </div>
                )}
                <div className={styles.attemptTableRow}>
                  <div className={styles.attemptTableLabel}>Submitted on</div>
                  <div className={styles.attemptTableValue}>
                    {formatSubmissionDate(attempt.submittedAt)}
                  </div>
                </div>
                <div className={styles.attemptTableRow}>
                  <div className={styles.attemptTableLabel}>Grade</div>
                  <div className={styles.attemptTableValue}>
                    <strong>
                      {attempt.grade !== null && attempt.grade !== undefined
                        ? `${attempt.grade}/${step.points ?? 0} points`
                        : attemptTimeline.status === 'ERROR'
                        ? 'Not graded'
                        : 'Pending'}
                    </strong>
                  </div>
                </div>
                <div className={styles.attemptTableFooterRow}>
                  <button
                    type="button"
                    className={styles.viewSubmissionLink}
                    onClick={() => setSelectedAttempt(attempt)}
                  >
                    View submission
                  </button>
                </div>
              </div>
            </div>
              );
            })}
        </div>
      )}

      {activeStatus === 'GRADED' && !canContinue && resolvedMinScore != null && resolvedMinScore > 0 && (
        <div className={styles.notGradedNotice} style={{ marginTop: '16px' }}>
          Minimum score to pass is {resolvedMinScore}/{step.points ?? 0} points. Re-attempt the step to achieve the passing score or reach the attempt limit to continue.
        </div>
      )}

      {onCompleteStep && canContinue && (
        <div className={styles.submissionBottomFooter}>
          <button
            type="button"
            className={styles.continueBtn}
            onClick={() => onCompleteStep(step)}
            disabled={isCompleting}
          >
            <span>
              {isCompleting
                ? 'Continuing...'
                : hasNextStep
                ? 'Continue to next step'
                : 'Complete assignment'}
            </span>
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        </div>
      )}

      {selectedAttempt && (
        <PastSubmissionModal
          isOpen={Boolean(selectedAttempt)}
          attempt={selectedAttempt}
          step={step}
          onClose={() => setSelectedAttempt(null)}
        />
      )}
    </div>
  );
}
