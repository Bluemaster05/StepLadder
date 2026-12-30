'use client';

import { useState, useSyncExternalStore } from 'react';
import { sanitizeInlineFeedback } from '@/lib/sanitizeFeedback';
import { isTipTapJson } from '@/app/components/assignment/types';
import { RichTextViewer } from '@/app/components/rich-text';
import { SubmissionContentDisplay } from '@/app/components/grading/SubmissionContentDisplay';
import { GRADING_STATUS_LABELS } from '@/app/components/grading-status';
import { GradeOverrideControl, type SaveGradeOverride } from '@/app/components/grade-override';
import { AttemptOverrideControl, type SaveAttemptOverride } from '@/app/components/student-override';
import type {
  GradeOverviewRolePrefix,
  StudentOverviewItem,
  StudentStepProgressItem,
} from './types';
import type { BrowseSubmissionFiles } from '@/app/components/zip-browser';
import { AttemptPager } from '@/app/components/pager';
import styles from './GradeOverviewView.module.css';
import { formatUserName } from '@/lib/userName';

export interface StepSubmissionsOverviewProps {
  /** Show "Not graded" for ungraded attempts instead of a zero score. */
  showNotGraded?: boolean;
  step: StudentStepProgressItem;
  student: StudentOverviewItem;
  rolePrefix: GradeOverviewRolePrefix;
  courseId: number;
  assignmentId: number;
  /** Left out for people who can't manage overrides */
  onOverrideGrade?: SaveGradeOverride;
  onOverrideAttempts?: SaveAttemptOverride;
  onBrowseFiles?: BrowseSubmissionFiles;
}

function formatSubmittedDate(dateStr?: string | null): string {
  if (!dateStr) return 'Submitted';
  try {
    return new Date(dateStr).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return dateStr;
  }
}

/**
 * Responsive feedback display that adapts height directly to the text content,
 * supporting TipTap JSON, HTML markup, and plain text without an iframe.
 */
const subscribeToNothing = () => () => {};

export function FeedbackCommentsDisplay({ content }: { content: string }) {
  const trimmed = content.trim();
  // Sanitizing needs the browser's DOM, so HTML waits until after hydration
  const isClient = useSyncExternalStore(subscribeToNothing, () => true, () => false);

  if (isTipTapJson(trimmed)) {
    return <RichTextViewer content={trimmed} />;
  }

  // If content contains HTML tags (e.g., <p>, <div>, <br>, <strong>, etc.)
  const hasHtml = /<[a-z][\s\S]*>/i.test(trimmed);
  if (hasHtml) {
    if (!isClient) return null;
    // Feedback is rendered inline, so it is cleaned again here (it isn't in an iframe)
    const clean = sanitizeInlineFeedback(trimmed);
    if (clean !== null) {
      return <div className={styles.htmlFeedback} dangerouslySetInnerHTML={{ __html: clean }} />;
    }
  }

  // Plain text (with line breaks preserved)
  return <span>{trimmed}</span>;
}

export function StepSubmissionsOverview({
  step,
  showNotGraded = false,
  onOverrideGrade,
  onOverrideAttempts,
  onBrowseFiles,
}: StepSubmissionsOverviewProps) {
  // One attempt at a time, newest first: a step can have any number of them
  const [attemptIndex, setAttemptIndex] = useState(0);
  const submissions = [...(step.submissions || [])].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() || b.id - a.id
  );

  const gradeControl = (step.status !== 'Not started' || step.gradeOverride) && (
    <GradeOverrideControl
      label="Step grade"
      points={step.points}
      grade={step.score}
      isOverridden={step.gradeOverride !== null}
      originalGrade={step.gradeOverride?.originalGrade ?? null}
      onSave={onOverrideGrade}
    />
  );

  const attemptControl = (
    <AttemptOverrideControl
      attemptsUsed={step.attemptsCount}
      baseMaxAttempts={step.maxAttempts ?? null}
      extraAttempts={step.attemptOverride?.extraAttempts ?? null}
      onSave={onOverrideAttempts}
    />
  );

  if (submissions.length === 0) {
    return (
      <div className={`${styles.stepSubmissionsArea} ${styles.withGrade}`}>
        {gradeControl}
        {attemptControl}
        <div className={styles.stepSubmissionsEmpty}>
          {step.status === 'Completed'
            ? 'Completed without a submission.'
            : step.status === 'In progress'
            ? 'In progress — no submissions yet.'
            : 'Not started.'}
        </div>
      </div>
    );
  }

  const isReadOnly =
    step.submissionType?.toLowerCase() === 'none' ||
    step.gradingType === 'NONE' ||
    step.gradingType?.toLowerCase() === 'none';

  const isManualCheckoff = step.gradingType === 'CHECKOFF' && !isReadOnly;
  const isAutograde = step.gradingType === 'AUTOGRADE' && !isReadOnly;

  const index = Math.min(attemptIndex, submissions.length - 1);
  const sub = submissions[index];
  const isGraded = sub.grade !== undefined && sub.grade !== null;
  const isAutograding = sub.status === 'QUEUED' || sub.status === 'RUNNING';
  const isError = sub.status === 'ERROR';

  const isDummyCompletedFeedback =
    sub.feedbackHtml?.trim() === '<p>Completed</p>' ||
    sub.feedbackHtml?.trim() === 'Completed';

  const hasFeedbackContent =
    Boolean(sub.feedbackHtml && sub.feedbackHtml.trim().length > 0) &&
    !isDummyCompletedFeedback;

  const showFeedbackComments = isManualCheckoff && hasFeedbackContent;
  const showAutograderOutput = isAutograde && hasFeedbackContent;

  return (
    <div className={`${styles.stepSubmissionsArea} ${styles.withGrade}`}>
      {gradeControl}
      {attemptControl}
      <div className={styles.attemptsList}>
        <div key={sub.id} className={styles.attemptCard}>
          {/* Header: Attempt Number, Date, and Graded Score in grayish white */}
          <div className={styles.attemptHeader}>
            <div className={styles.attemptMeta}>
              <span className={styles.attemptNumber}>
                Attempt {submissions.length - index}
              </span>
              <span className={styles.submittedTime}>
                {formatSubmittedDate(sub.createdAt)}
              </span>
            </div>

            <div className={styles.attemptHeaderRight}>
              <AttemptPager index={index} count={submissions.length} onChange={setAttemptIndex} />
              {isError ? (
                <span className={styles.statusNoticeError}>
                  {GRADING_STATUS_LABELS.ERROR}
                </span>
              ) : isAutograding ? (
                <span className={styles.statusNoticeMuted}>
                  {sub.status ? GRADING_STATUS_LABELS[sub.status as keyof typeof GRADING_STATUS_LABELS] || sub.status : 'Grading'}
                </span>
              ) : null}

              {/* Points earned / total points: clean grayish white, NO border, NO background */}
              <span className={styles.attemptPoints}>
                {!isGraded && showNotGraded
                  ? 'Not graded'
                  : `${isGraded ? sub.grade : 0}/${step.points}`}
              </span>
            </div>
          </div>

          {/* Submitted Content Preview */}
          <div className={styles.contentSection}>
            <span className={styles.contentLabel}>Submitted Content</span>
            <SubmissionContentDisplay
              content={sub.content}
              submissionId={sub.id}
              onBrowseFiles={onBrowseFiles}
            />
          </div>

          {/* Feedback Comments: ONLY for manual checkoff steps. Read-only / no manual check off steps must not have Feedback Comments */}
          {showFeedbackComments && (
            <div className={styles.feedbackSection}>
              <div className={styles.feedbackLabel}>Feedback Comments</div>
              <div className={styles.feedbackContent}>
                <FeedbackCommentsDisplay content={sub.feedbackHtml!} />
              </div>
            </div>
          )}

          {/* Autograder Output: for autograded steps */}
          {showAutograderOutput && (
            <div className={styles.feedbackSection}>
              <div className={styles.feedbackLabel}>Autograder Output</div>
              <div className={styles.feedbackContent}>
                <FeedbackCommentsDisplay content={sub.feedbackHtml!} />
              </div>
            </div>
          )}

          {/* Grader info notice */}
          {!isReadOnly && isManualCheckoff && sub.gradedBy && (
            <div className={styles.gradedByNotice}>
              Graded by <strong>{formatUserName(sub.gradedBy, 'Instructor')}</strong>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
