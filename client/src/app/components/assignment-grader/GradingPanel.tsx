'use client';

import type { StepResponseDto } from '@/lib/api/steps.api';
import type { SubmissionResponseDto } from '@/lib/api/submissions.api';
import { GradeOverrideControl, type SaveGradeOverride } from '@/app/components/grade-override';
import { AttemptOverrideControl, type SaveAttemptOverride } from '@/app/components/student-override';
import { GradingNotes } from '@/app/components/grading-notes';
import { feedbackDraftOf, isSubmissionGraded, type GradeDraft } from './types';
import styles from './GraderWorkspace.module.css';

export interface GradingPanelProps {
  latest: SubmissionResponseDto;
  step: StepResponseDto;
  /** Archived courses are read-only, so grades and feedback cannot be edited. */
  readOnly?: boolean;
  isScoredAutomatically: boolean;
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
  /** What the step keeps from the student's attempts; null when none is graded */
  earnedGrade: number | null;
  gradeOverride: number | null;
  /** Left out for people who can't override grades */
  onOverrideGrade?: SaveGradeOverride;
  /** Extra attempts granted to this student on this step, or null */
  extraAttempts?: number | null;
  /** Left out for people who can't grant extra attempts (or staff test submissions) */
  onOverrideAttempts?: SaveAttemptOverride;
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
  latest,
  step,
  readOnly = false,
  isScoredAutomatically,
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
  earnedGrade,
  gradeOverride,
  onOverrideGrade,
  extraAttempts = null,
  onOverrideAttempts,
}: GradingPanelProps) {
  const stepPoints = step.points ?? 0;
  const isGraded = isSubmissionGraded(latest);
  const isViewingOlder = viewedAttemptNumber !== latestAttemptNumber;
  const isReadOnly = readOnly || (isScoredAutomatically && isGraded);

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

      <GradingNotes format={step.gradingNotesFormat} content={step.gradingNotes} />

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
            {isGraded ? (
              <>
                {latest.grade ?? 0} <span>/ {stepPoints} points</span>
              </>
            ) : (
              'Not graded'
            )}
          </p>
          <p className={styles.fieldHint}>
            {readOnly
              ? isGraded && !isScoredAutomatically
                ? (
                    <>
                      Graded by <strong>{graderName}</strong> · Course is archived.
                    </>
                  )
                : 'Course is archived and read-only.'
              : 'This step is scored automatically.'}
          </p>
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
                aria-describedby={scoreError ? scoreHintId : undefined}
                onChange={(e) => onDraftChange(latest.id, 'grade', e.target.value)}
              />
              <span className={styles.scoreMax}>/ {stepPoints} points</span>
            </div>
            {scoreError && (
              <p id={scoreHintId} className={styles.fieldError} role="alert">
                {scoreError}
              </p>
            )}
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
          {isGraded && !isScoredAutomatically && (
            <p className={styles.fieldHint}>
              Graded by <strong>{graderName}</strong>
            </p>
          )}
        </>
      )}

      {(earnedGrade !== null || gradeOverride !== null) && (
        <div className={styles.stepGrade}>
          <GradeOverrideControl
            label="Step grade"
            points={stepPoints}
            grade={gradeOverride ?? earnedGrade}
            isOverridden={gradeOverride !== null}
            originalGrade={earnedGrade}
            onSave={onOverrideGrade}
          />
        </div>
      )}

      {step.max_attempts != null && (extraAttempts !== null || onOverrideAttempts) && (
        <div className={styles.stepGrade}>
          <AttemptOverrideControl
            attemptsUsed={latestAttemptNumber}
            baseMaxAttempts={step.max_attempts}
            extraAttempts={extraAttempts}
            onSave={onOverrideAttempts}
          />
        </div>
      )}
    </aside>
  );
}
