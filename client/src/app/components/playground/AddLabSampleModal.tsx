'use client';

import { useEffect } from 'react';
import modalStyles from '@/app/components/assignment/ConfirmPublishModal.module.css';
import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import { SAMPLE_KIND_HINTS, SAMPLE_KIND_LABELS, type LabSampleKind } from './types';
import styles from './playground.module.css';

const KINDS: LabSampleKind[] = ['ZIP', 'FILE', 'TEXT'];

export interface AddLabSampleForm {
  name: string;
  kind: LabSampleKind;
  file: File | null;
  textContent: string;
  expectedScore: string;
  onNameChange: (value: string) => void;
  onKindChange: (kind: LabSampleKind) => void;
  onFileChange: (file: File | null) => void;
  onTextChange: (value: string) => void;
  onExpectedScoreChange: (value: string) => void;
  onSubmit: () => void;
  saving: boolean;
  error: string | null;
  canSubmit: boolean;
}

export interface AddLabSampleModalProps {
  isOpen: boolean;
  onClose: () => void;
  form: AddLabSampleForm;
}

export function AddLabSampleModal({ isOpen, onClose, form }: AddLabSampleModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !form.saving) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, form.saving, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className={modalStyles.modalBackdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget && !form.saving) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-sample-title"
    >
      <form
        className={modalStyles.modalContainer}
        onSubmit={(e) => {
          e.preventDefault();
          form.onSubmit();
        }}
      >
        <div className={modalStyles.modalHeader}>
          <h2 id="add-sample-title" className={modalStyles.modalTitle}>
            Add sample
          </h2>
          <button
            type="button"
            className={modalStyles.modalCloseButton}
            onClick={onClose}
            aria-label="Close dialog"
            disabled={form.saving}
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

        <div className={`${modalStyles.modalBody} ${configStyles.fieldGrid}`}>
          <label className={`${configStyles.field} ${configStyles.fieldWide}`}>
            <span className={configStyles.label}>Name</span>
            <input
              className={configStyles.input}
              value={form.name}
              onChange={(e) => form.onNameChange(e.target.value)}
              placeholder="e.g. Passes every test"
              maxLength={80}
              autoFocus
            />
          </label>

          <fieldset className={`${configStyles.field} ${configStyles.fieldWide} ${configStyles.fieldset}`}>
            <legend className={configStyles.label}>Kind</legend>
            <div className={styles.kindChoice}>
              {KINDS.map((kind) => (
                <label key={kind} className={configStyles.radioOption}>
                  <input
                    type="radio"
                    name="sampleKind"
                    value={kind}
                    checked={form.kind === kind}
                    onChange={() => form.onKindChange(kind)}
                  />
                  {SAMPLE_KIND_LABELS[kind]}
                </label>
              ))}
            </div>
            <span className={configStyles.hint}>{SAMPLE_KIND_HINTS[form.kind]}</span>
          </fieldset>

          {form.kind === 'TEXT' ? (
            <label className={`${configStyles.field} ${configStyles.fieldWide}`}>
              <span className={configStyles.label}>Answer</span>
              <textarea
                className={`${configStyles.textarea} ${configStyles.mono} ${styles.sampleTextarea}`}
                value={form.textContent}
                maxLength={200000}
                onChange={(e) => form.onTextChange(e.target.value)}
                spellCheck={false}
              />
            </label>
          ) : (
            <label className={`${configStyles.field} ${configStyles.fieldWide}`}>
              <span className={configStyles.label}>{form.kind === 'ZIP' ? 'Zip file' : 'File'}</span>
              <input
                type="file"
                accept={form.kind === 'ZIP' ? '.zip' : undefined}
                onChange={(e) => form.onFileChange(e.target.files?.[0] ?? null)}
              />
            </label>
          )}

          <label className={configStyles.field}>
            <span className={configStyles.label}>Expected score (optional)</span>
            <input
              className={configStyles.input}
              type="number"
              min={0}
              step="any"
              value={form.expectedScore}
              onChange={(e) => form.onExpectedScoreChange(e.target.value)}
            />
            <span className={configStyles.hint}>Flagged when a run scores something else.</span>
          </label>

          {form.error && (
            <p className={`${modalStyles.modalSubtext} ${styles.resultError} ${configStyles.fieldWide}`} role="alert">
              {form.error}
            </p>
          )}
        </div>

        <div className={modalStyles.modalActions}>
          <button type="button" className={modalStyles.cancelButton} onClick={onClose} disabled={form.saving}>
            Cancel
          </button>
          <button type="submit" className={modalStyles.publishButton} disabled={!form.canSubmit || form.saving}>
            {form.saving ? 'Adding...' : 'Add sample'}
          </button>
        </div>
      </form>
    </div>
  );
}
