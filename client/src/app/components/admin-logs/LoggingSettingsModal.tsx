'use client';

import { useEffect } from 'react';
import modalStyles from '@/app/components/assignment/ConfirmPublishModal.module.css';
import runStyles from '@/app/components/grading-runs/grading-runs.module.css';
import {
  REQUEST_LOG_MODE_LABELS,
  type LoggingSettingsDraft,
  type LoggingSettingsDto,
  type RequestLogMode,
} from './types';
import styles from './admin-logs.module.css';

const MODES: RequestLogMode[] = ['ERRORS', 'ALL'];

export interface LoggingSettingsModalProps {
  isOpen: boolean;
  settings: LoggingSettingsDto | null;
  draft: LoggingSettingsDraft | null;
  onDraftChange: (next: LoggingSettingsDraft) => void;
  onSave: () => void;
  onClose: () => void;
  saving: boolean;
  message: string | null;
}

/** The request log mode and retention, in the same dialog style as the rest of the app. */
export function LoggingSettingsModal({
  isOpen,
  settings,
  draft,
  onDraftChange,
  onSave,
  onClose,
  saving,
  message,
}: LoggingSettingsModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, saving, onClose]);

  if (!isOpen || !settings || !draft) return null;
  const dirty =
    draft.requestLogMode !== settings.requestLogMode ||
    draft.logRetentionDays !== String(settings.logRetentionDays) ||
    draft.slowRequestMs !== String(settings.slowRequestMs);

  return (
    <div
      className={modalStyles.modalBackdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="log-settings-title"
    >
      <form
        className={modalStyles.modalContainer}
        onSubmit={(e) => {
          e.preventDefault();
          onSave();
        }}
      >
        <div className={modalStyles.modalHeader}>
          <h2 id="log-settings-title" className={modalStyles.modalTitle}>
            Logging settings
          </h2>
          <button
            type="button"
            className={modalStyles.modalCloseButton}
            onClick={onClose}
            aria-label="Close dialog"
            disabled={saving}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className={`${modalStyles.modalBody} ${styles.settingsFields}`}>
          <label className={runStyles.field}>
            Requests to keep
            <select
              className={runStyles.select}
              value={draft.requestLogMode}
              onChange={(e) =>
                onDraftChange({
                  ...draft,
                  requestLogMode: MODES.find((m) => m === e.target.value) ?? draft.requestLogMode,
                })
              }
              autoFocus
            >
              {MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {REQUEST_LOG_MODE_LABELS[mode]}
                </option>
              ))}
            </select>
          </label>
          <label className={runStyles.field}>
            A request is slow from (milliseconds)
            <input
              type="number"
              min={50}
              max={60000}
              className={runStyles.input}
              value={draft.slowRequestMs}
              onChange={(e) => onDraftChange({ ...draft, slowRequestMs: e.target.value })}
            />
          </label>
          <label className={runStyles.field}>
            Keep logs for (days)
            <input
              type="number"
              min={1}
              max={365}
              className={runStyles.input}
              value={draft.logRetentionDays}
              onChange={(e) => onDraftChange({ ...draft, logRetentionDays: e.target.value })}
            />
          </label>
          <p className={modalStyles.modalSubtext}>
            Errors and warnings from the API and grading workers are always kept, and so is how long
            every request took (see Performance). Recording every request also stores each request and response body (secrets removed), so the log grows
            much faster.
          </p>
          {message && (
            <p className={`${modalStyles.modalSubtext} ${runStyles.errorText}`} role="alert">
              {message}
            </p>
          )}
        </div>

        <div className={modalStyles.modalActions}>
          <button type="button" className={modalStyles.cancelButton} onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className={modalStyles.publishButton} disabled={!dirty || saving}>
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </form>
    </div>
  );
}
