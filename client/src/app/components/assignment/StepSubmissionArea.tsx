'use client';

import { useId, useState, type ReactNode } from 'react';
import { RichTextEditor } from '@/app/components/rich-text';
import { PlainTextEditor } from '@/app/components/plain-text';
import {
  effectiveStepMaxAttempts,
  formatFileSize,
  getKeptAttempt,
  getLatestAttempt,
  getStepSubmissionTypeName,
  isReadOnlyStep,
  scoreToFinish,
  timelineFromAttempt,
  type StepAttemptItem,
  type StepDisplayItem,
  type StepSubmissionState,
} from './types';
import { formatMinutes } from './stepTiming';
import { isRichTextEmpty } from '@/app/components/content-editor';
import { AttemptDetails, formatSubmissionDate } from './AttemptDetails';
import {
  GRADING_STATUS_LABELS,
  GradingTimelineDetails,
  ON_HOLD_TEXT,
  computeGradingTimings,
  formatDuration,
  formatStatusDuration,
  gradingStatusLabel,
  isAutogradeActive,
  useCountdown,
  useNow,
} from '@/app/components/grading-status';
import { AttemptPager } from '@/app/components/pager';
import { TruncatedText } from '@/app/components/tooltip';
import styles from './StepSubmission.module.css';
import {
  CODE_UPLOAD_ACCEPT,
  FILE_SUBMISSION_ACCEPT,
  isFileSubmissionType,
} from '@/lib/submissionFiles';

import type { BrowseSubmissionFiles } from '@/app/components/zip-browser';

export interface StepSubmissionAreaProps {
  step: StepDisplayItem;
  submission: StepSubmissionState;
  /** The assignment takes no more work: attempts stay readable, but nothing can be handed in. */
  isClosed?: boolean;
  /** The course is archived: show past work and grades without submission controls. */
  readOnly?: boolean;
  /** Teachers and TAs trying the step aren't held to its cooldown or grading delay. */
  skipsWaits?: boolean;
  onCompleteStep?: (step: StepDisplayItem) => void;
  isCompleting?: boolean;
  hasNextStep?: boolean;
  /** Whether the student may work on the next step already. */
  isNextStepOpen?: boolean;
  onBrowseFiles?: BrowseSubmissionFiles;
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

function ClockIcon() {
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
      <circle cx="12" cy="12" r="9" />
      <polyline points="12 7 12 12 15 14" />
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
  isClosed = false,
  readOnly = false,
  skipsWaits = false,
  onCompleteStep,
  isCompleting = false,
  hasNextStep = true,
  isNextStepOpen = true,
  onBrowseFiles,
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
  const timingNoteId = useId();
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
  const activeReattempt = statusFromProgress === 'GRADED' && isReattempting && !isClosed;
  const isAwaitingGrading = statusFromProgress === 'SUBMITTED_FOR_REVIEW';
  const activeStatus = isAwaitingGrading
    ? 'SUBMITTED_FOR_REVIEW'
    : activeReattempt
      ? 'IN_PROGRESS'
      : statusFromProgress;

  const maxAttempts = effectiveStepMaxAttempts(step);
  const extraAttempts = step.attemptOverride?.extraAttempts ?? 0;
  const attemptsCount = step.attempts?.length ?? step.attemptsMade ?? 0;
  const canReattempt = maxAttempts == null || attemptsCount < maxAttempts;
  const attemptsUsed = attemptsCount - (step.attempts?.filter((a) => a.isOnHold).length ?? 0);
  const attemptsLeft =
    maxAttempts != null ? Math.max(0, maxAttempts - attemptsUsed) : null;

  // Polled status is fresher than step progress while a job is running
  const timelineFor = (attempt: StepAttemptItem) =>
    gradingTimelines[attempt.id] ?? timelineFromAttempt(attempt);
  const latestAttempt = getLatestAttempt(step);
  const latestTimeline = latestAttempt ? timelineFor(latestAttempt) : null;
  const isAutograding = isAutogradeActive(latestTimeline?.status);
  const latestFailed = latestTimeline?.status === 'ERROR' && !activeReattempt;

  // A failed attempt reopens the step, unless that was the last attempt or no more work is taken
  const showEditor =
    !readOnly && !isClosed && activeStatus === 'IN_PROGRESS' && !(latestFailed && !canReattempt);

  // Live timer in the pill, plus one line of detail underneath when there's something to explain
  const now = useNow(isAutograding || latestTimeline?.status === 'AWAITING_REVIEW');
  const nowMs = now + gradingClockOffsetMs;
  const cooldownLeftMs = useCountdown(
    canReattempt && step.cooldownEndsAt
      ? new Date(step.cooldownEndsAt).getTime() - gradingClockOffsetMs
      : null
  );
  const isCoolingDown = cooldownLeftMs > 0;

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
          ? gradingStatusLabel(latestTimeline, nowMs)
          : 'Submitted for grading'
        : isClosed
          ? 'Closed'
          : 'In progress';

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
        {readOnly
          ? 'This attempt was not scored.'
          : isClosed
            ? 'This attempt was not scored. Ask your instructor to re-run grading.'
            : canReattempt
              ? 'This attempt was not scored. You can submit again, or ask your instructor to re-run grading.'
              : 'This attempt was not scored and you have no attempts left. Ask your instructor to re-run grading.'}
      </>
    );
  } else if (isAutograding && latestTimeline) {
    const timings = computeGradingTimings(latestTimeline, nowMs);
    pillDetail =
      `Submitted ${formatDuration(timings.sinceSubmissionMs)} ago` +
      (latestTimeline.isOnHold ? ` · ${ON_HOLD_TEXT.student}` : '') +
      (latestTimeline.status === 'RUNNING' && timings.queueWaitMs != null
        ? ` · waited ${formatDuration(timings.queueWaitMs)} in queue`
        : '') +
      (latestTimeline.isOnHold ? '' : ' · updates automatically');
  }

  const hasGrade = step.grade !== null && step.grade !== undefined;
  // Whether a step is finished is the server's call; in any order, a graded one can be left
  const canContinue = step.isComplete || (hasGrade && isNextStepOpen);

  const savedFeedback = feedbacks[step.id];
  // "Submitted" is old news once the attempt it was about has been graded
  const isSettled = latestTimeline?.status === 'GRADED' || latestTimeline?.status === 'ERROR';
  const feedback = savedFeedback?.success && isSettled ? undefined : savedFeedback;
  const feedbackAlert = feedback ? (
    <div
      className={`${styles.alert} ${feedback.success ? styles.alertSuccess : styles.alertError}`}
      role="alert"
    >
      {feedback.message}
    </div>
  ) : null;

  if (isReadOnlyStep(step)) {
    // Once it's complete, the button only leads on to the next step
    const canAct =
      !readOnly && Boolean(onCompleteStep) && (step.isComplete ? isNextStepOpen : !isClosed);
    const showClosed = isClosed && !readOnly && !step.isComplete;
    if (!feedback && !canAct && !showClosed) {
      return null;
    }

    return (
      <div className={styles.area}>
        {feedbackAlert}
        {showClosed && (
          <div className={styles.panel}>
            <div className={styles.panelFooter}>
              <span className={styles.footerNote}>Closed · Not completed</span>
            </div>
          </div>
        )}
        {canAct && onCompleteStep && (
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
                  <span>
                    {step.isComplete
                      ? 'Continue to next step'
                      : isCompleting
                        ? 'Marking complete…'
                        : 'Mark complete and continue'}
                  </span>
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
  const isSubmitting = submittingStepId === step.id;
  const attemptsText =
    attemptsLeft != null
      ? `${attemptsLeft} of ${maxAttempts} attempts left${extraAttempts > 0 ? ` (+${extraAttempts} extra)` : ''}`
      : 'Unlimited attempts';
  const keepsLatest = step.gradePolicy === 'LATEST';
  const gradeKept = getKeptAttempt(step);
  const keptLabel = keepsLatest ? 'Latest grade' : 'Highest grade';

  let panelSub: ReactNode = null;
  if (isGraded && step.gradeOverride) {
    const { originalGrade } = step.gradeOverride;
    panelSub =
      originalGrade === null
        ? 'Set by your instructor'
        : `Set by your instructor · Originally ${originalGrade}/${step.points ?? 0}`;
  } else if (isGraded) {
    panelSub = gradeKept ? (
      <>
        <span className={styles.gradeSource}>
          Attempt {gradeKept.attemptNumber}
        </span>
        {' · '}
        {keptLabel}
      </>
    ) : (
      keptLabel
    );
  } else if (activeStatus === 'SUBMITTED_FOR_REVIEW') {
    panelSub = !isAutograding && isCheckoff ? 'Awaiting instructor or TA checkoff.' : null;
  } else if (activeReattempt) {
    panelSub = keepsLatest && !step.gradeOverride
      ? `Working on attempt ${attemptsCount + 1}. Once graded, it replaces your current grade, even if it's lower.`
      : `Working on attempt ${attemptsCount + 1}. Your earlier score stays until you submit.`;
  } else if (latestFailed) {
    panelSub = null;
  } else if (isClosed && !readOnly) {
    panelSub = attemptsCount > 0 ? null : 'Not submitted';
  } else {
    panelSub = readOnly
      ? 'Submissions are closed.'
      : attemptsCount > 0
        ? 'Ready for another attempt'
        : 'Not submitted yet';
  }

  const neededScore = scoreToFinish(step);
  const showMinScoreNote =
    !readOnly && !isClosed && isGraded && hasNextStep && !canContinue && neededScore !== null;
  const showReattempt = !readOnly && isGraded && canReattempt;
  const showContinue = !readOnly && Boolean(onCompleteStep) && canContinue;
  const showPanel =
    readOnly ||
    isClosed ||
    attemptsCount > 0 ||
    activeStatus !== 'IN_PROGRESS' ||
    Boolean(feedback) ||
    showContinue;
  const showPanelFooter = (!readOnly && isGraded) || showContinue;

  // Shown above the submit button, so the waits are known before submitting
  const timingNotes: string[] = [];
  if (isCoolingDown) {
    timingNotes.push(`You can submit again in ${formatDuration(cooldownLeftMs)}.`);
  } else if (step.resubmitCooldownMinutes && attemptsLeft !== 1 && !skipsWaits) {
    timingNotes.push(`You must wait ${formatMinutes(step.resubmitCooldownMinutes)} after submitting before your next attempt.`);
  }
  if (step.gradingDelayMinutes && step.gradingType?.type === 'AUTOGRADE' && !skipsWaits) {
    timingNotes.push(`Grading starts ${formatMinutes(step.gradingDelayMinutes)} after you submit.`);
  }

  const submitDisabled =
    isSubmitting ||
    isCoolingDown ||
    (subType === 'RichText'
      ? isRichTextEmpty(richTextSubmissions[step.id] ?? null)
      : subType === 'PlainText'
        ? !plainTextSubmissions[step.id]?.trim()
        : !codeFiles[step.id]);

  const handleSubmit = async () => {
    const submit =
      subType === 'RichText'
        ? onSubmitRichText
        : subType === 'PlainText'
          ? onSubmitPlainText
          : onSubmitFile;
    // The answer box stays open until the answer is in, so a failed one can be sent again
    if (await submit(step)) setIsReattempting(false);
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
                {panelSub && <span className={styles.panelSub}>{panelSub}</span>}
              </div>
              {hasGrade && (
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
                {maxAttempts != null
                  ? `Score at least ${neededScore}/${step.points ?? 0} to unlock the next step, or use all ${maxAttempts} attempts.`
                  : `Score at least ${neededScore}/${step.points ?? 0} to unlock the next step.`}
              </p>
            )}
          </div>

          {showPanelFooter && (
            <div className={styles.panelFooter}>
              {/* The answer box below shows the attempts while it's open */}
              <span className={styles.footerNote}>
                {showEditor || isClosed ? '' : attemptsText}
                {!showEditor && !isClosed && isCoolingDown && ` · Next attempt in ${formatDuration(cooldownLeftMs)}`}
              </span>
              <div className={styles.actions}>
                {showReattempt && (
                  <button
                    type="button"
                    className={styles.button}
                    onClick={() => setIsReattempting(true)}
                    disabled={isClosed}
                  >
                    {isClosed ? 'Closed' : 'Re-attempt step'}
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
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    // Or choosing the same file again wouldn't count as a change
                    e.target.value = '';
                    if (file) onFileSelect(step.id, file);
                  }}
                  disabled={isSubmitting}
                />
                <span className={styles.fileDropzoneMain}>
                  <span className={styles.fileDropzoneIcon} aria-hidden="true">
                    <UploadIcon />
                  </span>
                  <span className={styles.fileDropzoneText}>
                    <TruncatedText className={styles.fileDropzoneTitle} focusable={false}>
                      {codeFiles[step.id]
                        ? codeFiles[step.id]!.name
                        : isCodeUpload
                          ? 'Choose a .zip archive'
                          : 'Choose a file to upload'}
                    </TruncatedText>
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

          {timingNotes.length > 0 && (
            <div className={styles.timingNote} id={timingNoteId}>
              <ClockIcon />
              <div>
                {timingNotes.map((note) => (
                  <p key={note}>{note}</p>
                ))}
              </div>
            </div>
          )}

          <div className={styles.composerFooter}>
            <div className={styles.composerMeta}>
              <span>{attemptsText}</span>
              {step.points !== undefined && <span>Worth {plural(step.points, 'point')}</span>}
            </div>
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
                aria-describedby={timingNotes.length > 0 ? timingNoteId : undefined}
              >
                {isSubmitting ? 'Submitting…' : isCheckoff ? 'Request checkoff' : 'Submit step'}
              </button>
            </div>
          </div>
        </section>
      )}

      {sortedAttempts.length > 0 && (
        <section aria-label="Attempts">
          <div className={styles.attemptsHeader}>
            <p className={styles.heading}>
              {sortedAttempts.length === 1 ? 'Your attempt' : `Your attempts · ${sortedAttempts.length}`}
            </p>
            <AttemptPager index={pageIndex} count={sortedAttempts.length} onChange={setAttemptPage} />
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
                      {gradingStatusLabel(attemptTimeline, nowMs)}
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
                    <AttemptDetails attempt={attempt} step={step} onBrowseFiles={onBrowseFiles} />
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
