'use client';

import type { FormEvent } from 'react';
import type { GraderQueueItemDto } from '@/lib/api/grader-queue.api';
import type { SubmissionResponseDto } from '@/lib/api/submissions.api';
import {
  feedbackDraftOf,
  getGraderDisplayName,
  isSubmissionGraded,
  type GradeDraft,
  type GraderActions,
} from './types';
import styles from './GraderWorkspace.module.css';

const EMPTY_DRAFT: GradeDraft = { grade: '', feedback: '' };

export interface GradeFormProps {
  item: GraderQueueItemDto;
  latest: SubmissionResponseDto;
  points: number;
  /** Archived courses are read-only, so grades and feedback cannot be edited. */
  readOnly: boolean;
  isScoredAutomatically: boolean;
  isAutograding: boolean;
  /** Saving opens the next submission in the list */
  advances: boolean;
  actions: GraderActions;
}

function validateScore(score: string, maxPoints: number): string | null {
  const value = Number(score);
  if (score === '') return null;
  if (Number.isNaN(value)) return 'Enter a number.';
  if (value < 0) return "Score can't be below 0.";
  if (value > maxPoints) return `Score can't be more than ${maxPoints}.`;
  return null;
}

/** The score, feedback and submit button in one row under the work. */
export function GradeForm({
  item,
  latest,
  points,
  readOnly,
  isScoredAutomatically,
  isAutograding,
  advances,
  actions,
}: GradeFormProps) {
  const isGraded = isSubmissionGraded(latest);

  if (readOnly || (isScoredAutomatically && isGraded)) {
    return (
      <div className={styles.gradeForm}>
        <p className={styles.readOnlyScore}>
          {isGraded ? (
            <>
              {latest.grade ?? 0} <span>/ {points}</span>
            </>
          ) : (
            'Not graded'
          )}
        </p>
        {!readOnly ? (
          <p className={styles.hint}>This step is scored automatically.</p>
        ) : (
          isGraded &&
          !isScoredAutomatically && (
            <p className={styles.hint}>
              Graded by <strong>{getGraderDisplayName(latest)}</strong>
            </p>
          )
        )}
      </div>
    );
  }

  const draft = actions.gradeDrafts[latest.id] ?? EMPTY_DRAFT;
  const isSaving = actions.savingSubIds.has(latest.id);
  const saveError = actions.saveErrors[latest.id];
  const score = draft.grade.trim();
  const scoreError = validateScore(score, points);
  const hasChanges = Number(score) !== latest.grade || draft.feedback !== feedbackDraftOf(latest);
  const canSave = !isSaving && score !== '' && scoreError === null && (!isGraded || hasChanges);
  const error = scoreError ?? saveError;
  const errorId = `grade-error-${latest.id}`;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (canSave) actions.onSaveGrade(item);
  };

  return (
    <form className={styles.gradeForm} onSubmit={handleSubmit} noValidate>
      <div className={styles.gradeRow}>
        <div>
          <label htmlFor={`grade-${latest.id}`} className={styles.fieldLabel}>
            Score
          </label>
          <div className={styles.scoreRow}>
            <input
              id={`grade-${latest.id}`}
              type="number"
              min="0"
              max={points}
              className={styles.scoreInput}
              value={draft.grade}
              aria-invalid={scoreError !== null}
              aria-describedby={error ? errorId : undefined}
              onChange={(e) => actions.onDraftChange(latest.id, 'grade', e.target.value)}
            />
            <span className={styles.muted}>/ {points}</span>
          </div>
        </div>
        <div className={styles.feedbackField}>
          <label htmlFor={`feedback-${latest.id}`} className={styles.fieldLabel}>
            Feedback
          </label>
          <textarea
            id={`feedback-${latest.id}`}
            rows={1}
            className={styles.feedbackInput}
            placeholder="Add feedback for the student"
            value={draft.feedback}
            onChange={(e) => actions.onDraftChange(latest.id, 'feedback', e.target.value)}
          />
        </div>
        <button type="submit" className={styles.submitButton} disabled={!canSave}>
          {isSaving ? 'Saving...' : isGraded ? 'Update grade' : advances ? 'Submit and next' : 'Submit grade'}
        </button>
      </div>

      {error && (
        <p id={errorId} className={styles.fieldError} role="alert">
          {error}
        </p>
      )}
      {isAutograding && <p className={styles.hint}>Saving a grade replaces autograding for this attempt.</p>}
      {isGraded && (
        <p className={styles.hint}>
          Graded by <strong>{getGraderDisplayName(latest)}</strong>
        </p>
      )}
    </form>
  );
}
