'use client';

import type { SubmissionResponseDto } from '@/lib/api/submissions.api';
import { GradingNotes } from '@/app/components/grading-notes';
import { isScoredAutomatically } from './graderDisplay';
import { feedbackDraftOf, isSubmissionGraded, type GradeDraft, type StepSubmissionItem } from './types';
import styles from './GraderWorkspace.module.css';

export interface GradingPanelProps {
  item: StepSubmissionItem;
  latestAttemptNumber: number;
  viewedAttemptNumber: number;
  draft: GradeDraft;
  graderName: string;
  isSaving: boolean;
  isAutograding: boolean;
  saveError?: string;
  onDraftChange: (subId: number, field: 'grade' | 'feedback', value: string) => void;
  onSaveGrade: (subId: number) => void;
  onBackToLatest: () => void;
}

function validateScore(score: string, maxPoints: number): string | null {
  const value = Number(score);
  if (score === '') return null;
  if (Number.isNaN(value)) return 'Enter a number.';
  if (value < 0) return "Score can't be below 0.";
  if (value > maxPoints) return `Score can't be more than ${maxPoints}.`;
  return null;
}

function hasChanges(latest: SubmissionResponseDto, draft: GradeDraft, score: string): boolean {
  return Number(score) !== latest.grade || draft.feedback !== feedbackDraftOf(latest);
}

export function GradingPanel({
  item,
  latestAttemptNumber,
  viewedAttemptNumber,
  draft,
  graderName,
  isSaving,
  isAutograding,
  saveError,
  onDraftChange,
  onSaveGrade,
  onBackToLatest,
}: GradingPanelProps) {
  const latest = item.latestSubmission;
  const stepPoints = item.step.points ?? 0;
  const isGraded = isSubmissionGraded(latest);
  const isViewingOlder = viewedAttemptNumber !== latestAttemptNumber;
  const isReadOnly = isScoredAutomatically(item.step) && isGraded;

  const score = draft.grade.trim();
  const scoreError = validateScore(score, stepPoints);
  const isScoreMissing = score === '';
  const isSaveDisabled =
    isSaving ||
    isAutograding ||
    isScoreMissing ||
    scoreError !== null ||
    (isGraded && !hasChanges(latest, draft, score));

  const scoreHintId = `grade-hint-${latest.id}`;

  return (
    <aside className={styles.gradingPanel} aria-label="Grading">
      <h3 className={styles.panelHeading}>Grade attempt {latestAttemptNumber}</h3>

      <GradingNotes format={item.step.gradingNotesFormat} content={item.step.gradingNotes} />

      {isViewingOlder && (
        <p className={styles.olderNotice}>
          You&apos;re viewing attempt {viewedAttemptNumber}. Grades apply to the latest attempt.
          <button type="button" className={styles.linkButton} onClick={onBackToLatest}>
            Back to latest
          </button>
        </p>
      )}

      {isReadOnly ? (
        <div>
          <p className={styles.fieldLabel}>Score</p>
          <p className={styles.readOnlyScore}>
            {latest.grade ?? 0} <span>/ {stepPoints} points</span>
          </p>
          <p className={styles.fieldHint}>This step is scored automatically.</p>
        </div>
      ) : (
        <>
          <div>
            <label htmlFor={`grade-${latest.id}`} className={styles.fieldLabel}>
              Score
            </label>
            <div className={styles.scoreRow}>
              <input
                id={`grade-${latest.id}`}
                type="number"
                min="0"
                max={stepPoints}
                className={styles.scoreInput}
                placeholder="Score"
                value={draft.grade}
                aria-invalid={scoreError !== null}
                aria-describedby={scoreHintId}
                onChange={(e) => onDraftChange(latest.id, 'grade', e.target.value)}
              />
              <span className={styles.scoreMax}>/ {stepPoints} points</span>
            </div>
            <p
              id={scoreHintId}
              className={scoreError ? styles.fieldError : styles.fieldHint}
              role={scoreError ? 'alert' : undefined}
            >
              {scoreError ?? (isScoreMissing ? 'Enter a score to submit.' : '')}
            </p>
          </div>

          <div>
            <label htmlFor={`feedback-${latest.id}`} className={styles.fieldLabel}>
              Feedback
            </label>
            <textarea
              id={`feedback-${latest.id}`}
              className={styles.feedbackInput}
              placeholder="Add feedback for the student"
              value={draft.feedback}
              onChange={(e) => onDraftChange(latest.id, 'feedback', e.target.value)}
            />
          </div>

          <button
            type="button"
            className={styles.submitButton}
            disabled={isSaveDisabled}
            onClick={() => onSaveGrade(latest.id)}
          >
            {isSaving ? (isGraded ? 'Saving...' : 'Submitting...') : isGraded ? 'Change Grade' : 'Submit Grade'}
          </button>

          {isAutograding && (
            <p className={styles.fieldHint}>You can grade this once autograding finishes.</p>
          )}
          {saveError && (
            <p className={styles.fieldError} role="alert">
              {saveError}
            </p>
          )}
          {isGraded && !isScoredAutomatically(item.step) && (
            <p className={styles.fieldHint}>
              Graded by <strong>{graderName}</strong>
            </p>
          )}
        </>
      )}
    </aside>
  );
}
