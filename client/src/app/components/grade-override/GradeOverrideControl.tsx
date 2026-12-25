'use client';

import { useId, useState, type FormEvent } from 'react';
import type { SaveGradeOverride } from './types';
import styles from './GradeOverride.module.css';

export interface GradeOverrideControlProps {
  /** "Step grade" or "Assignment grade" */
  label: string;
  /** The most the grade can be */
  points: number;
  /** The grade that counts now, overridden or not */
  grade: number | null;
  isOverridden: boolean;
  /** What the student's work earned; null when nothing is graded */
  originalGrade: number | null;
  /** Left out for people who can see an override but not change it */
  onSave?: SaveGradeOverride;
}

function gradeError(draft: string, points: number): string | null {
  if (draft.trim() === '') return null;
  const value = Number(draft);
  if (!Number.isInteger(value)) return 'Enter a whole number.';
  if (value < 0) return "Grade can't be below 0.";
  if (value > points) return `Grade can't be more than ${points}.`;
  return null;
}

/** Shows a grade with the one it replaced, and lets the teacher set, change or remove it. */
export function GradeOverrideControl({
  label,
  points,
  grade,
  isOverridden,
  originalGrade,
  onSave,
}: GradeOverrideControlProps) {
  const inputId = useId();
  const errorId = useId();
  /** Null while not editing */
  const [draft, setDraft] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  if (!isOverridden && !onSave) return null;

  const save = async (next: number | null) => {
    if (!onSave) return;
    setIsSaving(true);
    setSaveError(null);
    const error = await onSave(next);
    setIsSaving(false);
    if (error) setSaveError(error);
    else setDraft(null);
  };

  const draftError = draft === null ? null : gradeError(draft, points);
  const canSave = draft !== null && draft.trim() !== '' && draftError === null && !isSaving;
  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (canSave) void save(Number(draft));
  };
  const error = draftError ?? saveError;

  return (
    <div className={styles.control}>
      <div className={styles.summary}>
        <span className={styles.label}>{label}</span>
        <span className={styles.grade}>
          {grade ?? '–'}/{points}
        </span>
        {isOverridden && (
          <span className={styles.original}>
            {originalGrade === null ? 'Originally not graded' : `Originally ${originalGrade}/${points}`}
          </span>
        )}
      </div>

      {onSave && draft === null && (
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.link}
            disabled={isSaving}
            onClick={() => {
              setSaveError(null);
              setDraft(grade === null ? '' : String(grade));
            }}
          >
            {isOverridden ? 'Edit override' : 'Override grade'}
          </button>
          {isOverridden && (
            <button type="button" className={styles.link} disabled={isSaving} onClick={() => void save(null)}>
              {isSaving ? 'Removing...' : 'Remove override'}
            </button>
          )}
        </div>
      )}

      {onSave && draft !== null && (
        <form className={styles.actions} onSubmit={handleSubmit} noValidate>
          <label htmlFor={inputId} className={styles.visuallyHidden}>
            New {label.toLowerCase()}
          </label>
          <input
            id={inputId}
            type="number"
            min={0}
            max={points}
            step={1}
            autoFocus
            className={styles.input}
            value={draft}
            aria-invalid={draftError !== null}
            aria-describedby={error ? errorId : undefined}
            onChange={(e) => setDraft(e.target.value)}
          />
          <span className={styles.original}>/ {points}</span>
          <button type="submit" className={styles.save} disabled={!canSave}>
            {isSaving ? 'Saving...' : 'Save'}
          </button>
          <button
            type="button"
            className={styles.link}
            disabled={isSaving}
            onClick={() => {
              setSaveError(null);
              setDraft(null);
            }}
          >
            Cancel
          </button>
        </form>
      )}

      {error && (
        <p id={errorId} className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
