'use client';

import { useState } from 'react';
import type { SubmissionResponseDto } from '@/lib/api/submissions.api';
import { SubmissionContentDisplay } from '@/app/components/grading/SubmissionContentDisplay';
import { HtmlViewer } from '@/app/components/html-viewer';
import {
  GRADING_STATUS_LABELS,
  GradingTimelineDetails,
  isAutogradeActive,
  type GradingTimeline,
} from '@/app/components/grading-status';
import {
  isSubmissionGraded,
  timelineFromSubmission,
  getGraderDisplayName,
  type GradeDraft,
  type StepSubmissionItem,
  type StudentInfo,
} from './types';
import styles from './AssignmentGraderView.module.css';

export interface AssignmentGraderSubmissionCardProps {
  item: StepSubmissionItem;
  studentMap: Map<number, StudentInfo>;
  courseTeacherId?: number | null;
  draft: GradeDraft;
  isSaving: boolean;
  isSaved: boolean;
  timeline?: GradingTimeline;
  clockOffsetMs: number;
  isRegrading: boolean;
  regradeError?: string | null;
  onDraftChange: (subId: number, field: 'grade' | 'feedback', value: string) => void;
  onSaveGrade: (subId: number) => void;
  onRegrade: (subId: number) => void;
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

export function AssignmentGraderSubmissionCard({
  item,
  studentMap,
  courseTeacherId,
  draft,
  isSaving,
  isSaved,
  timeline: propTimeline,
  clockOffsetMs,
  isRegrading,
  regradeError,
  onDraftChange,
  onSaveGrade,
  onRegrade,
}: AssignmentGraderSubmissionCardProps) {
  const [historyExpanded, setHistoryExpanded] = useState(false);

  const { step, latestSubmission: latestSub, allSubmissions } = item;
  const stepPoints = step.points ?? 0;
  const isGraded = isSubmissionGraded(latestSub);

  const isNoManualGrading =
    step.gradingType?.type === 'AUTOGRADE' || step.gradingType?.type === 'NONE';

  const timeline = propTimeline ?? timelineFromSubmission(latestSub);
  const isAutograding = isAutogradeActive(timeline.status);
  const showTimeline = timeline.queuedAt !== null || timeline.status === 'ERROR';

  const maxAttempts = step.max_attempts;
  const currentAttempt = latestSub.solution?.attempts ?? 1;

  const parsedDraftGrade = draft.grade.trim() === '' ? NaN : Number(draft.grade);
  const isScoreChanged = !isNaN(parsedDraftGrade) && parsedDraftGrade !== latestSub.grade;
  const isSaveDisabled = isSaving || isAutograding || (isGraded && !isScoreChanged);

  return (
    <div className={styles.submissionCard}>
      {/* Card Header */}
      <div className={styles.cardHeader}>
        <div className={styles.headerLeftCol}>
          {item.assignmentTitle && (
            <span className={styles.assignmentBadge}>
              {item.assignmentTitle}
            </span>
          )}
          {/* Step Indicator Badge */}
          <span className={styles.stepBadge}>
            Step {step.order}
            {(step as { title?: string }).title ? `: ${(step as { title?: string }).title}` : ''}
          </span>

          <div className={styles.studentMeta}>
            <span className={styles.studentName}>{item.studentName}</span>
            <span className={styles.studentEmail}>{item.studentEmail}</span>
          </div>
        </div>

        <div className={styles.headerRightCol}>
          <span className={styles.attemptBadge}>
            Attempt {currentAttempt}
            {maxAttempts ? ` of ${maxAttempts}` : ''}
          </span>

          {isGraded ? (
            <span className={styles.gradedBadge}>
              Graded: {latestSub.grade} / {stepPoints} pts
            </span>
          ) : timeline.status === 'ERROR' ? (
            <span className={styles.gradingFailedBadge}>
              {GRADING_STATUS_LABELS.ERROR}
            </span>
          ) : isAutograding ? (
            <span className={styles.autogradingBadge}>
              {GRADING_STATUS_LABELS[timeline.status as keyof typeof GRADING_STATUS_LABELS] || 'Grading'}
            </span>
          ) : (
            <span className={styles.needsGradingBadge}>Needs Grading</span>
          )}

          <span className={styles.submissionTime}>
            {formatSubmittedDate(latestSub.createdAt)}
          </span>
        </div>
      </div>

      {/* Autograding Timeline if active or failed */}
      {showTimeline && (
        <div className={styles.gradingTimelineSection}>
          <GradingTimelineDetails
            timeline={timeline}
            clockOffsetMs={clockOffsetMs}
            audience="staff"
            onRegrade={
              timeline.status === 'ERROR' ? () => onRegrade(latestSub.id) : undefined
            }
            isRegrading={isRegrading}
            regradeError={regradeError ?? null}
          />
        </div>
      )}

      {/* Submitted Content Preview */}
      <div className={styles.contentSection}>
        <span className={styles.contentLabel}>Submitted Content:</span>
        <SubmissionContentDisplay
          content={latestSub.content}
          submissionId={latestSub.id}
        />
      </div>

      {/* Grading Area */}
      {isNoManualGrading && isGraded ? (
        <div className={styles.autogradedResultSummary}>
          <div className={styles.resultScoreRow}>
            <span className={styles.resultScoreLabel}>Score:</span>
            <span className={styles.resultScoreValue}>
              <strong>{latestSub.grade ?? 0}</strong> / {stepPoints} pts
            </span>
          </div>
          {latestSub.feedbackHtml && (
            <div className={styles.readOnlyFeedbackBox}>
              <span className={styles.readOnlyFeedbackLabel}>Feedback / Autograder Output:</span>
              <div className={styles.readOnlyFeedbackContent}>
                <HtmlViewer html={latestSub.feedbackHtml} />
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Manual Inline Grading Form */
        <div className={styles.gradingForm}>
          <div className={styles.gradingInputsRow}>
            <div className={styles.gradeScoreGroup}>
              <label htmlFor={`grade-${latestSub.id}`} className={styles.inputLabel}>
                Score:
              </label>
              <div className={styles.scoreInputWrapper}>
                <input
                  id={`grade-${latestSub.id}`}
                  type="number"
                  min="0"
                  max={stepPoints}
                  className={styles.scoreInput}
                  placeholder="Score"
                  value={draft.grade}
                  onChange={(e) => onDraftChange(latestSub.id, 'grade', e.target.value)}
                />
                <span className={styles.scoreMaxText}>/ {stepPoints} pts</span>
              </div>
            </div>

            <div className={styles.feedbackGroup}>
              <label htmlFor={`feedback-${latestSub.id}`} className={styles.inputLabel}>
                Feedback Comments:
              </label>
              <textarea
                id={`feedback-${latestSub.id}`}
                className={styles.feedbackTextarea}
                placeholder="add additional feedback..."
                value={draft.feedback}
                onChange={(e) => onDraftChange(latestSub.id, 'feedback', e.target.value)}
              />
            </div>
          </div>

          <div className={styles.gradingActions}>
            <button
              type="button"
              className={styles.saveGradeBtn}
              disabled={isSaveDisabled}
              onClick={() => onSaveGrade(latestSub.id)}
            >
              {isSaving ? (isGraded ? 'Saving...' : 'Submitting...') : isGraded ? 'Change Grade' : 'Submit Grade'}
            </button>

            {!isNoManualGrading && isGraded && (
              <span className={styles.gradedByNotice}>
                Graded by <strong>{getGraderDisplayName(latestSub, studentMap, courseTeacherId)}</strong>
              </span>
            )}

            {isAutograding && (
              <span className={styles.autogradingNotice}>
                You can grade this once autograding finishes.
              </span>
            )}

            {isSaved && (
              <span className={styles.saveSuccessNotice}>
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                <span>Grade submitted</span>
              </span>
            )}
          </div>
        </div>
      )}

      {/* Prior Attempts History Accordion */}
      {allSubmissions.length > 1 && (
        <div className={styles.historySection}>
          <button
            type="button"
            className={styles.historyToggleBtn}
            onClick={() => setHistoryExpanded(!historyExpanded)}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{
                transform: historyExpanded ? 'rotate(90deg)' : 'none',
                transition: 'transform 0.15s ease',
              }}
            >
              <polyline points="9 18 15 12 9 6" />
            </svg>
            <span>
              {historyExpanded ? 'Hide' : 'View'} previous attempts ({allSubmissions.length - 1})
            </span>
          </button>

          {historyExpanded && (
            <div className={styles.historyList}>
              {allSubmissions.slice(1).map((priorSub, pIdx) => {
                const attemptNum =
                  priorSub.solution?.attempts ?? allSubmissions.length - 1 - pIdx;

                return (
                  <div key={priorSub.id} className={styles.historyItem}>
                    <div className={styles.historyItemHeader}>
                      <span>Attempt {attemptNum}</span>
                      <span>{formatSubmittedDate(priorSub.createdAt)}</span>
                      <span>
                        {priorSub.grade !== undefined && priorSub.grade !== null
                          ? `Grade: ${priorSub.grade} / ${stepPoints} pts`
                          : priorSub.status === 'ERROR'
                            ? GRADING_STATUS_LABELS.ERROR
                            : 'Ungraded'}
                      </span>
                      {!isNoManualGrading && isSubmissionGraded(priorSub) && (
                        <span className={styles.historyGradedBy}>
                          Graded by {getGraderDisplayName(priorSub, studentMap, courseTeacherId)}
                        </span>
                      )}
                    </div>
                    <div className={styles.priorContentSection}>
                      <SubmissionContentDisplay
                        content={priorSub.content}
                        submissionId={priorSub.id}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
