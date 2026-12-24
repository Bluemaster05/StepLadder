'use client';

import { useEffect } from 'react';
import modalStyles from '@/app/components/assignment/ConfirmPublishModal.module.css';
import runStyles from '@/app/components/grading-runs/grading-runs.module.css';
import { formatRequestDuration } from '@/app/components/admin-logs';
import type { EndpointKey, EndpointLimitsDraft } from './types';
import styles from './admin-performance.module.css';

export interface EndpointLimitsModalProps {
  endpoint: EndpointKey;
  /** What endpoints without their own slow limit use. */
  defaultSlowRequestMs: number;
  draft: EndpointLimitsDraft;
  onDraftChange: (next: EndpointLimitsDraft) => void;
  onSave: () => void;
  onClose: () => void;
  saving: boolean;
  message: string | null;
}

/** One endpoint's own slow limit, and the time its requests are flagged from. */
export function EndpointLimitsModal({
  endpoint,
  defaultSlowRequestMs,
  draft,
  onDraftChange,
  onSave,
  onClose,
  saving,
  message,
}: EndpointLimitsModalProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [saving, onClose]);

  return (
    <div
      className={modalStyles.modalBackdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="endpoint-limits-title"
    >
      <form
        className={modalStyles.modalContainer}
        onSubmit={(e) => {
          e.preventDefault();
          onSave();
        }}
      >
        <div className={modalStyles.modalHeader}>
          <h2 id="endpoint-limits-title" className={modalStyles.modalTitle}>
            Endpoint limits
          </h2>
        </div>

        <div className={`${modalStyles.modalBody} ${styles.limitFields}`}>
          <p className={`${modalStyles.modalSubtext} ${runStyles.mono} ${styles.route}`}>
            {endpoint.method} {endpoint.route}
          </p>
          <label className={runStyles.field}>
            Slow from (milliseconds)
            <input
              type="number"
              min={1}
              max={600000}
              className={runStyles.input}
              placeholder={`${defaultSlowRequestMs} (the default)`}
              value={draft.slowRequestMs}
              onChange={(e) => onDraftChange({ ...draft, slowRequestMs: e.target.value })}
              autoFocus
            />
          </label>
          <p className={modalStyles.modalSubtext}>
            Slow requests are recorded with their database queries. Leave this empty to use the default,{' '}
            {formatRequestDuration(defaultSlowRequestMs)}.
          </p>
          <label className={runStyles.checkboxField}>
            <input
              type="checkbox"
              checked={draft.flag}
              onChange={(e) => onDraftChange({ ...draft, flag: e.target.checked })}
            />
            Flag requests that take too long
          </label>
          {draft.flag && (
            <label className={runStyles.field}>
              Flag from (milliseconds)
              <input
                type="number"
                min={1}
                max={600000}
                required
                className={runStyles.input}
                value={draft.flagOverMs}
                onChange={(e) => onDraftChange({ ...draft, flagOverMs: e.target.value })}
              />
            </label>
          )}
          <p className={modalStyles.modalSubtext}>
            Flagged requests are always recorded, and marked here and on the Logs page. This starts with new requests.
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
          <button type="submit" className={modalStyles.publishButton} disabled={saving}>
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </form>
    </div>
  );
}
