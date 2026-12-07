'use client';

import { useId, useState, type ReactNode } from 'react';
import { RichTextEditor } from '@/app/components/rich-text';
import { PlainTextEditor } from '@/app/components/plain-text';
import {
  formatFileSize,
  getHighestGradedAttempt,
  getLatestAttempt,
  getStepSubmissionTypeName,
  timelineFromAttempt,
  type StepAttemptItem,
  type StepDisplayItem,
  type StepSubmissionState,
} from './types';
import { AttemptDetails, formatSubmissionDate } from './AttemptDetails';
import {
  GRADING_STATUS_LABELS,
  GradingTimelineDetails,
  computeGradingTimings,
  formatDuration,
  formatStatusDuration,
  isAutogradeActive,
  useNow,
} from '@/app/components/grading-status';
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
      <polyline points="9 18 15 12 9 6" />
    </svg>
  );
}

function UploadIcon() {
  return (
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
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </svg>
  );
}

function CloseIcon() {
  return (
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
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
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

  // Which attempt the pager shows (0 = latest) and which attempts are expanded
  const [attemptPage, setAttemptPage] = useState(0);
  const [expandedAttemptIds, setExpandedAttemptIds] = useState<Set<number>>(() => new Set());
  const attemptDetailsId = useId();
  // Jump back to the latest attempt when a new one is submitted
  const attemptCount = step.attempts?.length ?? 0;
  const [seenAttemptCount, setSeenAttemptCount] = useState(attemptCount);
  if (seenAttemptCount !== attemptCount) {
    setSeenAttemptCount(attemptCount);
    setAttemptPage(0);
  }
  const [isReattempting, setIsReattempting] = useState(false);

  const subType = getStepSubmissionTypeName(step);
  const isCodeUpload = subType === 'FileUpload';

  const statusFromProgress = step.submissionStatus ?? 'IN_PROGRESS';
  const activeReattempt = statusFromProgress === 'GRADED' && isReattempting;
  const isAwaitingGrading = statusFromProgress === 'SUBMITTED_FOR_REVIEW';
  const activeStatus = isAwaitingGrading
    ? 'SUBMITTED_FOR_REVIEW'
    : activeReattempt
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
  const latestFailed = latestTimeline?.status === 'ERROR' && !activeReattempt;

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
        <span className={styles.detailError}>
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
              <span className={styles.footerNote}>Nothing to submit for this step</span>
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
  const highestGradedAttempt = getHighestGradedAttempt(step);

  let panelSub: ReactNode;
  if (isGraded) {
    panelSub = highestGradedAttempt ? (
      <>
        <span className={styles.gradeSource}>
          Attempt {highestGradedAttempt.attemptNumber}
        </span>
        {' · '}
        Highest grade
      </>
    ) : isUngraded ? (
      'This step is not graded'
    ) : (
      'Highest grade'
    );
  } else if (activeStatus === 'SUBMITTED_FOR_REVIEW') {
    panelSub = isAutograding
      ? 'Your latest attempt is being graded'
      : isCheckoff
        ? 'Received — waiting for a TA or instructor to check it off'
        : 'Received — waiting for grading';
  } else if (activeReattempt) {
    panelSub = `Working on attempt ${attemptsCount + 1}. Your earlier score stays until you submit.`;
  } else if (latestFailed) {
    panelSub = 'Your last attempt could not be graded';
  } else {
    panelSub = attemptsCount > 0 ? 'Ready for another attempt' : 'Not submitted yet';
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
    setIsReattempting(false);
    if (subType === 'RichText') onSubmitRichText(step);
    else if (subType === 'PlainText') onSubmitPlainText(step);
    else onSubmitFile(step);
  };

  const sortedAttempts = [...(step.attempts ?? [])].sort((a, b) => b.attemptNumber - a.attemptNumber);

  const pageIndex = Math.min(attemptPage, Math.max(0, sortedAttempts.length - 1));

  const toggleAttempt = (attemptId: number) => {
    setExpandedAttemptIds((prev) => {
      const next = new Set(prev);
      if (next.has(attemptId)) next.delete(attemptId);
      else next.add(attemptId);
      return next;
    });
  };

  return (
    <div className={styles.area}>
      {showPanel && (
        <section className={styles.panel} aria-label="Submission status">
          <div className={styles.panelBody}>
            <div className={styles.panelTop}>
              <div className={styles.panelStatus}>
                <span className={styles.pill}>
                  <span
                    className={`${styles.dot} ${DOT_CLASS[badgeVariant]}`}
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

            {pillDetail && <p className={styles.detail}>{pillDetail}</p>}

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
              placeholder="Type or format your answer…"
              minHeight="140px"
              maxHeight="280px"
            />
          )}

          {subType === 'PlainText' && (
            <PlainTextEditor
              value={plainTextSubmissions[step.id] ?? ''}
              onChange={(text) => onPlainTextChange(step.id, text)}
              placeholder="Type your answer…"
              minHeight="140px"
              maxHeight="280px"
            />
          )}

          {isFileSubmissionType(subType) && (
            <div className={styles.filePicker}>
              <label
                className={`${styles.fileDropzone} ${codeFiles[step.id] ? styles.fileDropzoneHasFile : ''}`}
              >
                <input
                  type="file"
                  accept={isCodeUpload ? CODE_UPLOAD_ACCEPT : FILE_SUBMISSION_ACCEPT}
                  className={styles.fileInputHidden}
                  onChange={(e) =>
                    onFileSelect(step.id, e.target.files && e.target.files[0] ? e.target.files[0] : null)
                  }
                  disabled={isSubmitting}
                />
                <span className={styles.fileDropzoneMain}>
                  <span className={styles.fileDropzoneIcon} aria-hidden="true">
                    <UploadIcon />
                  </span>
                  <span className={styles.fileDropzoneText}>
                    <span className={styles.fileDropzoneTitle}>
                      {codeFiles[step.id]
                        ? codeFiles[step.id]!.name
                        : isCodeUpload
                          ? 'Choose a .zip archive'
                          : 'Choose a file to upload'}
                    </span>
                    <span className={styles.fileDropzoneHint}>
                      {codeFiles[step.id]
                        ? `${formatFileSize(codeFiles[step.id]!.size)} · Click to replace`
                        : isCodeUpload
                          ? step.maxUploadMb != null
                            ? `.zip archive · up to ${step.maxUploadMb} MB`
                            : '.zip archive'
                          : step.maxUploadMb != null
                            ? `Image, PDF, document, or zip · up to ${step.maxUploadMb} MB`
                            : 'Image, PDF, document, or zip'}
                    </span>
                  </span>
                </span>
              </label>

              {codeFiles[step.id] && (
                <button
                  type="button"
                  className={styles.fileClearButton}
                  onClick={() => onFileSelect(step.id, null)}
                  title="Remove selected file"
                  aria-label="Remove selected file"
                >
                  <CloseIcon />
                </button>
              )}
            </div>
          )}

          <div className={styles.composerFooter}>
            <div className={styles.composerMeta}>
              <span>{attemptsText}</span>
              {step.points !== undefined && <span>Worth {plural(step.points, 'point')}</span>}
              {isUngraded && <span>This step is not graded</span>}
            </div>
            {!isUngraded && (
              <div className={styles.actions}>
                {activeReattempt && (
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
          <div className={styles.attemptsHeader}>
            <p className={styles.heading}>
              {sortedAttempts.length === 1 ? 'Your attempt' : `Your attempts · ${sortedAttempts.length}`}
            </p>
            {sortedAttempts.length > 1 && (
              <div className={styles.pager} role="group" aria-label="Browse attempts">
                <button
                  type="button"
                  className={styles.pagerButton}
                  onClick={() => setAttemptPage(pageIndex - 1)}
                  disabled={pageIndex === 0}
                  aria-label="Newer attempt"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polyline points="15 18 9 12 15 6" />
                  </svg>
                </button>
                <span className={styles.pagerLabel} aria-live="polite">
                  {pageIndex + 1} of {sortedAttempts.length}
                </span>
                <button
                  type="button"
                  className={styles.pagerButton}
                  onClick={() => setAttemptPage(pageIndex + 1)}
                  disabled={pageIndex === sortedAttempts.length - 1}
                  aria-label="Older attempt"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </button>
              </div>
            )}
          </div>
          {(() => {
            const attempt = sortedAttempts[pageIndex];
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
            const expanded = expandedAttemptIds.has(attempt.id);
            return (
              <div className={`${styles.attemptCard} ${expanded ? styles.attemptCardExpanded : ''}`}>
                <button
                  type="button"
                  className={styles.attempt}
                  onClick={() => toggleAttempt(attempt.id)}
                  aria-expanded={expanded}
                  aria-controls={attemptDetailsId}
                  aria-label={`${expanded ? 'Hide' : 'Show'} details for attempt ${attempt.attemptNumber}`}
                >
                  <span className={styles.attemptNumber} aria-hidden="true">
                    {attempt.attemptNumber}
                  </span>
                  <span className={styles.attemptMain}>
                    <span className={styles.attemptTitle}>
                      Attempt {attempt.attemptNumber}
                      {pageIndex === 0 && sortedAttempts.length > 1 && (
                        <span className={styles.latest}>Latest</span>
                      )}
                    </span>
                    <span className={styles.attemptMeta}>{formatSubmissionDate(attempt.submittedAt)}</span>
                  </span>
                  <span className={styles.attemptRight}>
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
                    <svg
                      className={`${styles.attemptChevron} ${expanded ? styles.attemptChevronOpen : ''}`}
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
                  </span>
                </button>
                {expanded && (
                  <div id={attemptDetailsId} className={styles.attemptDetails}>
                    {isAutogradedAttempt && (
                      <div className={styles.attemptMeta}>
                        <GradingTimelineDetails
                          timeline={attemptTimeline}
                          clockOffsetMs={gradingClockOffsetMs}
                          audience="student"
                          compact
                        />
                      </div>
                    )}
                    <AttemptDetails attempt={attempt} step={step} />
                  </div>
                )}
              </div>
            );
          })()}
        </section>
      )}
    </div>
  );
}
