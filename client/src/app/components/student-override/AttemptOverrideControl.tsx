'use client';

import { useId, useState, type FormEvent } from 'react';
import { MAX_EXTRA_ATTEMPTS, type SaveAttemptOverride } from './types';
import styles from './StudentOverride.module.css';

export interface AttemptOverrideControlProps {
  /** Attempts the student has already submitted */
  attemptsUsed: number;
  /** The step's default limit; null means unlimited (control is hidden) */
  baseMaxAttempts: number | null;
  /** Extra attempts currently granted, or null when none */
  extraAttempts: number | null;
  /** Left out for people who can see an override but not change it */
  onSave?: SaveAttemptOverride;
}

function extraAttemptsError(draft: string): string | null {
  if (draft.trim() === '') return null;
  const value = Number(draft);
  if (!Number.isInteger(value)) return 'Enter a whole number.';
  if (value < 1) return 'Enter at least 1 extra attempt.';
  if (value > MAX_EXTRA_ATTEMPTS) return `Enter at most ${MAX_EXTRA_ATTEMPTS.toLocaleString('en-US')}.`;
  return null;
}

/** Shows a student's attempt allowance on a limited step and lets the teacher grant or remove extra attempts. */
export function AttemptOverrideControl({
  attemptsUsed,
  baseMaxAttempts,
  extraAttempts,
  onSave,
}: AttemptOverrideControlProps) {
  const inputId = useId();
  const errorId = useId();
  /** Null while not editing */
  const [draft, setDraft] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  if (baseMaxAttempts === null) return null;
  const isOverridden = extraAttempts !== null && extraAttempts > 0;
  if (!isOverridden && !onSave) return null;

  const effectiveMax = baseMaxAttempts + (isOverridden ? extraAttempts : 0);

  const save = async (next: number | null) => {
    if (!onSave) return;
    setIsSaving(true);
    setSaveError(null);
    const error = await onSave(next);
    setIsSaving(false);
    if (error) setSaveError(error);
    else setDraft(null);
  };

  const draftError = draft === null ? null : extraAttemptsError(draft);
  const canSave = draft !== null && draft.trim() !== '' && draftError === null && !isSaving;
  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (canSave) void save(Number(draft));
  };
  const error = draftError ?? saveError;

  return (
    <div className={styles.control}>
      <div className={styles.summary}>
        <span className={styles.label}>Attempts</span>
        <span className={styles.value}>
          {attemptsUsed} of {effectiveMax}
        </span>
        {isOverridden && (
          <span className={styles.detail}>
            +{extraAttempts} extra (base {baseMaxAttempts})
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
              setDraft(isOverridden ? String(extraAttempts) : '1');
            }}
          >
            {isOverridden ? 'Edit extra attempts' : 'Grant extra attempts'}
          </button>
          {isOverridden && (
            <button
              type="button"
              className={styles.link}
              disabled={isSaving}
              onClick={() => void save(null)}
            >
              {isSaving ? 'Removing...' : 'Remove override'}
            </button>
          )}
        </div>
      )}

      {onSave && draft !== null && (
        <form className={styles.actions} onSubmit={handleSubmit} noValidate>
          <label htmlFor={inputId} className={styles.visuallyHidden}>
            Extra attempts
          </label>
          <span className={styles.detail}>+</span>
          <input
            id={inputId}
            type="number"
            min={1}
            max={MAX_EXTRA_ATTEMPTS}
            step={1}
            autoFocus
            className={styles.numberInput}
            value={draft}
            aria-invalid={draftError !== null}
            aria-describedby={error ? errorId : undefined}
            onChange={(e) => setDraft(e.target.value)}
          />
          <span className={styles.detail}>
            extra (total {draftError === null && draft.trim() !== '' ? baseMaxAttempts + Number(draft) : '–'})
          </span>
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
