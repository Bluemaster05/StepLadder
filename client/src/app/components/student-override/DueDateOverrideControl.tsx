'use client';

import { useId, useState, type FormEvent } from 'react';
import { toDatetimeLocalString } from '@/app/components/course/types';
import {
  formatOverrideDateTime,
  type DueDateOverride,
  type SaveDueDateOverride,
} from './types';
import styles from './StudentOverride.module.css';

export interface DueDateOverrideControlProps {
  /** The assignment's class due date, or null if none is set */
  baseDueDate: string | null;
  /** The student's override, or null when using the class due date */
  dueDateOverride: DueDateOverride | null;
  /** Left out for people who can see an override but not change it */
  onSave?: SaveDueDateOverride;
}

function defaultDraftDate(baseDueDate: string | null, override: DueDateOverride | null): string {
  if (override?.dueDate) return toDatetimeLocalString(override.dueDate);
  if (baseDueDate) return toDatetimeLocalString(baseDueDate);
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T23:59`;
}

/** Shows a student's effective due date on an assignment and lets the teacher set or remove an extension. */
export function DueDateOverrideControl({
  baseDueDate,
  dueDateOverride,
  onSave,
}: DueDateOverrideControlProps) {
  const inputId = useId();
  const errorId = useId();
  /** Null while not editing */
  const [draft, setDraft] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const isOverridden = dueDateOverride !== null;
  if (!isOverridden && !onSave) return null;

  const effectiveDueDate = dueDateOverride?.dueDate ?? baseDueDate;

  const save = async (nextIso: string | null) => {
    if (!onSave) return;
    setIsSaving(true);
    setSaveError(null);
    const error = await onSave(nextIso);
    setIsSaving(false);
    if (error) setSaveError(error);
    else setDraft(null);
  };

  const parsedDate = draft ? new Date(draft) : null;
  const isDraftValid = parsedDate !== null && !Number.isNaN(parsedDate.getTime());
  const canSave = draft !== null && draft.trim() !== '' && isDraftValid && !isSaving;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (canSave && parsedDate) void save(parsedDate.toISOString());
  };

  return (
    <div className={styles.control}>
      <div className={styles.summary}>
        <span className={styles.label}>Due date</span>
        <span className={styles.value}>
          {effectiveDueDate ? formatOverrideDateTime(effectiveDueDate) : 'No due date'}
        </span>
        {isOverridden && (
          <span className={styles.detail}>
            {dueDateOverride.originalDueDate
              ? `Class due ${formatOverrideDateTime(dueDateOverride.originalDueDate)}`
              : 'No class due date'}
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
              setDraft(defaultDraftDate(baseDueDate, dueDateOverride));
            }}
          >
            {isOverridden ? 'Edit extension' : baseDueDate ? 'Extend due date' : 'Set due date'}
          </button>
          {isOverridden && (
            <button
              type="button"
              className={styles.link}
              disabled={isSaving}
              onClick={() => void save(null)}
            >
              {isSaving ? 'Removing...' : 'Remove extension'}
            </button>
          )}
        </div>
      )}

      {onSave && draft !== null && (
        <form className={styles.actions} onSubmit={handleSubmit} noValidate>
          <label htmlFor={inputId} className={styles.visuallyHidden}>
            Student due date
          </label>
          <input
            id={inputId}
            type="datetime-local"
            autoFocus
            className={styles.dateInput}
            value={draft}
            aria-describedby={saveError ? errorId : undefined}
            onChange={(e) => setDraft(e.target.value)}
          />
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

      {saveError && (
        <p id={errorId} className={styles.error} role="alert">
          {saveError}
        </p>
      )}
    </div>
  );
}
