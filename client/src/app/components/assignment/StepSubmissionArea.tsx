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
import legacy from '@/app/(app)/assignments/[id]/assignment.module.css';
import styles from './StepSubmission.module.css';
import {
  CODE_UPLOAD_ACCEPT,
  FILE_SUBMISSION_ACCEPT,
  isFileSubmissionType,
} from '@/lib/submissionFiles';

export interface StepSubmissionAreaProps {
  step: StepDisplayItem;
  submission: StepSubmissionState;
  onCompleteStep?: (step: StepDisplayItem) => void;
  isCompleting?: boolean;
  hasNextStep?: boolean;
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

function ArrowIcon() {
  return (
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
  );
}

const DOT_CLASS = {
  error: styles.dotError,
  graded: styles.dotGraded,
  submitted: styles.dotSubmitted,
  inProgress: '',
} as const;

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
  const isCodeUpload = subType === 'FileUpload';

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

  const feedback = feedbacks[step.id];
  const feedbackAlert = feedback ? (
    <div
      className={`${styles.alert} ${feedback.success ? styles.alertSuccess : styles.alertError}`}
      role="alert"
    >
      {feedback.message}
    </div>
  ) : null;

  if (subType === 'None') {
    if (!feedback && !onCompleteStep) {
      return null;
    }

    return (
      <div className={styles.area}>
        {feedbackAlert}
        {onCompleteStep && (
          <div className={styles.panel}>
            <div className={styles.panelFooter}>
              <span className={styles.footerNote}>Nothing to submit for this step.</span>
              <div className={styles.actions}>
                <button
                  type="button"
                  className={`${styles.button} ${styles.buttonPrimary}`}
                  onClick={() => onCompleteStep(step)}
                  disabled={isCompleting}
                >
                  <span>{isCompleting ? 'Marking complete…' : 'Mark complete and continue'}</span>
                  <ArrowIcon />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  const isGraded = activeStatus === 'GRADED';
  const isCheckoff = step.gradingType?.type === 'CHECKOFF';
  const isUngraded = step.gradingType?.type === 'NONE';
  const isSubmitting = submittingStepId === step.id;
  const attemptsText =
    attemptsLeft != null ? `${attemptsLeft} of ${maxAttempts} attempts left` : 'Unlimited attempts';
  const hasScore = step.grade !== null && step.grade !== undefined;

  let panelSub: string;
  if (isGraded) {
    panelSub = `${plural(attemptsCount, 'attempt')} submitted`;
  } else if (activeStatus === 'SUBMITTED_FOR_REVIEW') {
    panelSub = isAutograding
      ? 'Your latest attempt is being graded.'
      : isCheckoff
        ? 'Received. Waiting for a TA or your teacher to check it off.'
        : 'Received. Waiting for grading.';
  } else if (isReattempting) {
    panelSub = `Working on attempt ${attemptsCount + 1}. Your earlier score stays until you submit.`;
  } else if (latestFailed) {
    panelSub = 'Your last attempt could not be graded.';
  } else {
    panelSub = attemptsCount > 0 ? 'Ready for another attempt.' : 'Not submitted yet.';
  }

  const showMinScoreNote =
    isGraded && !canContinue && resolvedMinScore != null && resolvedMinScore > 0;
  const showReattempt = isGraded && canReattempt;
  const showContinue = Boolean(onCompleteStep) && canContinue;
  const showPanel =
    attemptsCount > 0 || activeStatus !== 'IN_PROGRESS' || Boolean(feedback) || showContinue;
  const showPanelFooter = isGraded || showContinue;

  const submitDisabled =
    isSubmitting ||
    (subType === 'RichText'
      ? !richTextSubmissions[step.id] ||
        !richTextSubmissions[step.id].content ||
        richTextSubmissions[step.id].content!.length === 0
      : subType === 'PlainText'
        ? !plainTextSubmissions[step.id]?.trim()
        : !codeFiles[step.id]);

  const handleSubmit = () => {
    if (subType === 'RichText') onSubmitRichText(step);
    else if (subType === 'PlainText') onSubmitPlainText(step);
    else onSubmitFile(step);
  };

  const sortedAttempts = [...(step.attempts ?? [])].sort((a, b) => b.attemptNumber - a.attemptNumber);

  return (
    <div className={styles.area}>
      {showPanel && (
        <section className={styles.panel} aria-label="Submission status">
          <div className={styles.panelBody}>
            <div className={styles.panelTop}>
              <div className={styles.panelStatus}>
                <span className={styles.pill}>
                  <span
                    className={`${styles.dot} ${DOT_CLASS[badgeVariant]} ${isAutograding ? styles.dotPulse : ''}`}
                    aria-hidden="true"
                  />
                  <span aria-live="polite">{badgeLabel}</span>
                  {pillDuration && <span className={styles.pillMeta}>{pillDuration}</span>}
                </span>
                <span className={styles.panelSub}>{panelSub}</span>
              </div>
              {hasScore && (
                <span className={styles.score} aria-label={`Score ${step.grade} of ${step.points ?? 0}`}>
                  {step.grade}
                  <span className={styles.scoreTotal}>/{step.points ?? 0}</span>
                </span>
              )}
            </div>

            {pillDetail && (
              <p className={styles.detail}>
                {latestFailed && latestTimeline ? (
                  <>
                    <span className={styles.detailError}>
                      {withFullStop(latestTimeline.errorReason ?? 'Grading failed')}
                    </span>{' '}
                    {canReattempt
                      ? 'This attempt was not scored. You can submit again, or ask your instructor to re-run grading.'
                      : 'This attempt was not scored and you have no attempts left. Ask your instructor to re-run grading.'}
                  </>
                ) : (
                  pillDetail
                )}
              </p>
            )}

            {feedbackAlert}

            {showMinScoreNote && (
              <p className={styles.notice}>
                You need at least {resolvedMinScore}/{step.points ?? 0} points to move on. Try again to
                reach it, or use all your attempts to continue.
              </p>
            )}
          </div>

          {showPanelFooter && (
            <div className={styles.panelFooter}>
              {/* The answer box below shows the attempts while it's open */}
              <span className={styles.footerNote}>{showEditor ? '' : attemptsText}</span>
              <div className={styles.actions}>
                {showReattempt && (
                  <button type="button" className={styles.button} onClick={() => setIsReattempting(true)}>
                    Re-attempt step
                  </button>
                )}
                {showContinue && onCompleteStep && (
                  <button
                    type="button"
                    className={`${styles.button} ${styles.buttonPrimary}`}
                    onClick={() => onCompleteStep(step)}
                    disabled={isCompleting}
                  >
                    <span>
                      {isCompleting
                        ? 'Continuing…'
                        : hasNextStep
                          ? 'Continue to next step'
                          : 'Complete assignment'}
                    </span>
                    <ArrowIcon />
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {showEditor && (
        <section className={styles.composer} aria-label="Your answer">
          <p className={styles.heading}>
            {attemptsCount > 0 ? `Attempt ${attemptsCount + 1}` : 'Your answer'}
          </p>

          {subType === 'RichText' && (
            <RichTextEditor
              initialContent={richTextSubmissions[step.id]}
              onChange={(json) => onRichTextChange(step.id, json)}
              placeholder="Type or format your rich text answer here..."
              minHeight="140px"
              maxHeight="280px"
            />
          )}

          {subType === 'PlainText' && (
            <PlainTextEditor
              value={plainTextSubmissions[step.id] ?? ''}
              onChange={(text) => onPlainTextChange(step.id, text)}
              placeholder="Type your plain text answer here..."
              minHeight="140px"
              maxHeight="280px"
            />
          )}

          {isFileSubmissionType(subType) && (
            <div className={legacy.fileInputGroup}>
              <label className={legacy.fileInputLabel}>
                <input
                  type="file"
                  accept={isCodeUpload ? CODE_UPLOAD_ACCEPT : FILE_SUBMISSION_ACCEPT}
                  className={legacy.fileInputHidden}
                  onChange={(e) =>
                    onFileSelect(step.id, e.target.files && e.target.files[0] ? e.target.files[0] : null)
                  }
                  disabled={isSubmitting}
                />
                <span className={legacy.fileSelectButton}>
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
                      : isCodeUpload
                        ? 'Choose a .zip file...'
                        : 'Choose a file...'}
                  </span>
                </span>
              </label>

              {codeFiles[step.id] && (
                <button
                  type="button"
                  className={legacy.clearFileBtn}
                  onClick={() => onFileSelect(step.id, null)}
                  title="Remove selected file"
                  aria-label="Remove selected file"
                >
                  ✕
                </button>
              )}
            </div>
          )}

          <div className={styles.composerFooter}>
            <div className={styles.composerMeta}>
              <span>{attemptsText}</span>
              {step.points !== undefined && <span>Worth {plural(step.points, 'point')}</span>}
              {isFileSubmissionType(subType) && step.maxUploadMb != null && (
                <span>
                  {isCodeUpload ? 'Zip file' : 'Image, PDF, document or zip'}, up to {step.maxUploadMb} MB
                </span>
              )}
              {isUngraded && <span>This step is not graded.</span>}
            </div>
            {!isUngraded && (
              <div className={styles.actions}>
                {isReattempting && (
                  <button
                    type="button"
                    className={`${styles.button} ${styles.buttonGhost}`}
                    onClick={() => setIsReattempting(false)}
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="button"
                  className={`${styles.button} ${styles.buttonPrimary}`}
                  onClick={handleSubmit}
                  disabled={submitDisabled}
                >
                  {isSubmitting ? 'Submitting…' : isCheckoff ? 'Request checkoff' : 'Submit step'}
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {sortedAttempts.length > 0 && (
        <section aria-label="Attempts">
          <p className={styles.heading}>
            {sortedAttempts.length === 1 ? 'Your attempt' : `Your attempts · ${sortedAttempts.length}`}
          </p>
          <div className={styles.attempts}>
            {sortedAttempts.map((attempt, index) => {
              const attemptTimeline = timelineFor(attempt);
              const isAutogradedAttempt = attemptTimeline.queuedAt !== null;
              const status = attemptTimeline.status;
              const dotClass =
                status === 'GRADED'
                  ? styles.dotGraded
                  : status === 'ERROR'
                    ? styles.dotError
                    : styles.dotSubmitted;
              const graded = attempt.grade !== null && attempt.grade !== undefined;
              return (
                <div key={attempt.id} className={styles.attempt}>
                  <span className={styles.attemptNumber} aria-hidden="true">
                    {attempt.attemptNumber}
                  </span>
                  <div className={styles.attemptMain}>
                    <span className={styles.attemptTitle}>
                      Attempt {attempt.attemptNumber}
                      {index === 0 && sortedAttempts.length > 1 && (
                        <span className={styles.latest}>Latest</span>
                      )}
                    </span>
                    <span className={styles.attemptMeta}>{formatSubmissionDate(attempt.submittedAt)}</span>
                    {isAutogradedAttempt && (
                      <span className={styles.attemptMeta}>
                        <GradingTimelineDetails
                          timeline={attemptTimeline}
                          clockOffsetMs={gradingClockOffsetMs}
                          audience="student"
                          compact
                        />
                      </span>
                    )}
                  </div>
                  <div className={styles.attemptRight}>
                    <span className={styles.attemptStatus}>
                      <span className={`${styles.dot} ${dotClass}`} aria-hidden="true" />
                      {GRADING_STATUS_LABELS[status]}
                    </span>
                    <span className={`${styles.attemptGrade} ${graded ? '' : styles.attemptGradeMuted}`}>
                      {graded
                        ? `${attempt.grade}/${step.points ?? 0}`
                        : status === 'ERROR'
                          ? 'Not graded'
                          : 'Pending'}
                    </span>
                    <button
                      type="button"
                      className={styles.viewLink}
                      onClick={() => setSelectedAttempt(attempt)}
                      aria-label={`View attempt ${attempt.attemptNumber}`}
                    >
                      View
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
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
