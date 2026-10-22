'use client';

import DOMPurify from 'dompurify';
import { RichTextViewer } from '@/app/components/rich-text';
import { SubmissionContentDisplay } from '@/app/components/grading/SubmissionContentDisplay';
import { GRADING_STATUS_LABELS } from '@/app/components/grading-status';
import type {
  GradeOverviewRolePrefix,
  StudentOverviewItem,
  StudentStepProgressItem,
} from './types';
import styles from './GradeOverviewView.module.css';

export interface StepSubmissionsOverviewProps {
  step: StudentStepProgressItem;
  student: StudentOverviewItem;
  rolePrefix: GradeOverviewRolePrefix;
  courseId: number;
  assignmentId: number;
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
function FeedbackCommentsDisplay({ content }: { content: string }) {
  const trimmed = content.trim();

  // If content is a serialized TipTap JSON doc
  let parsedDoc: Record<string, unknown> | null = null;
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && parsed.type === 'doc') {
        parsedDoc = parsed as Record<string, unknown>;
      }
    } catch {
      // Not JSON doc
    }
  }

  if (parsedDoc) {
    return <RichTextViewer content={parsedDoc} />;
  }

  // If content contains HTML tags (e.g., <p>, <div>, <br>, <strong>, etc.)
  const hasHtml = /<[a-z][\s\S]*>/i.test(trimmed);
  // Feedback is rendered inline, so it is cleaned again here (it isn't in an iframe)
  if (hasHtml && DOMPurify.isSupported) {
    const clean = DOMPurify.sanitize(trimmed, {
      USE_PROFILES: { html: true },
      FORBID_TAGS: ['style', 'link', 'form'],
    });
    return <div dangerouslySetInnerHTML={{ __html: clean }} />;
  }

  // Plain text (with line breaks preserved)
  return <span>{trimmed}</span>;
}

export function StepSubmissionsOverview({
  step,
}: StepSubmissionsOverviewProps) {
  const submissions = step.submissions || [];

  if (submissions.length === 0) {
    return (
      <div className={styles.stepSubmissionsArea}>
        <div className={styles.stepSubmissionsEmpty}>
          {step.status === 'Completed'
            ? 'Completed without submission (manual checkoff or completion criteria).'
            : step.status === 'In progress'
            ? 'In progress — no attempts have been submitted yet.'
            : 'Not started.'}
        </div>
      </div>
    );
  }

  // Chronological order: oldest attempt (Attempt 1) to newest
  const chronologicalSubmissions = [...submissions].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  const isReadOnly =
    step.submissionType?.toLowerCase() === 'none' ||
    step.gradingType === 'NONE' ||
    step.gradingType?.toLowerCase() === 'none';

  const isManualCheckoff = step.gradingType === 'CHECKOFF' && !isReadOnly;
  const isAutograde = step.gradingType === 'AUTOGRADE' && !isReadOnly;

  return (
    <div className={styles.stepSubmissionsArea}>
      <div className={styles.attemptsList}>
        {chronologicalSubmissions.map((sub, index) => {
          const attemptNumber = index + 1;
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
            <div key={sub.id} className={styles.attemptCard}>
              {/* Header: Attempt Number, Date, and Graded Score in grayish white */}
              <div className={styles.attemptHeader}>
                <div className={styles.attemptMeta}>
                  <span className={styles.attemptNumber}>
                    Attempt {attemptNumber} of {chronologicalSubmissions.length}
                  </span>
                  <span className={styles.submittedTime}>
                    {formatSubmittedDate(sub.createdAt)}
                  </span>
                </div>

                <div className={styles.attemptHeaderRight}>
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
                    {isGraded ? sub.grade : 0}/{step.points}
                  </span>
                </div>
              </div>

              {/* Submitted Content Preview */}
              <div className={styles.contentSection}>
                <span className={styles.contentLabel}>Submitted Content</span>
                <SubmissionContentDisplay
                  content={sub.content}
                  submissionId={sub.id}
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
                  Graded by <strong>{sub.gradedBy.email.split('@')[0]}</strong>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
