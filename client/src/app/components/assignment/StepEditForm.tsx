'use client';

import { isFileSubmissionType } from '@/lib/submissionFiles';
import type { ChangeEvent } from 'react';
import { RichTextEditor } from '@/app/components/rich-text';
import { HtmlViewer } from '@/app/components/html-viewer';
import { getStepSubmissionTypeName, type StepDisplayItem, type StepEditDraft } from './types';
import { GraderConfigSelect } from '@/app/components/grader-configs/GraderConfigSelect';
import type { GraderConfigOption } from '@/app/components/grader-configs/types';
import { ImageBuildStatusPill } from '@/app/components/grading-runs/ImageBuildStatusPill';
import type { StepGraderBuildDto } from '@/lib/api/grader-images.api';
import Link from 'next/link';
import styles from '@/app/(app)/assignments/[id]/assignment.module.css';

export interface StepEditFormProps {
  step: StepDisplayItem;
  draft: StepEditDraft;
  error: string | null;
  isSaving: boolean;
  isDeleting?: boolean;
  onDraftChange: (patch: Partial<StepEditDraft>) => void;
  onHtmlFileUpload: (e: ChangeEvent<HTMLInputElement>) => void;
  onCancel: () => void;
  onSave: () => void;
  onPublish?: () => void;
  onSaveDraft?: () => void;
  onDelete?: () => void;
  /** Choices for an autograded step's grading environment. */
  graderConfigOptions?: GraderConfigOption[];
  /** Platform-wide upload maximum in MB, for the upload limit hint. */
  platformMaxUploadMb?: number | null;
  /** The image this step's runs use, when its config has a setup or build command. */
  graderBuild?: StepGraderBuildDto | null;
}

/** The saved step's grader image: built once from its config's setup and build commands. */
function GraderImageStatus({
  graderBuild,
  graderConfigOptions,
}: {
  graderBuild: StepGraderBuildDto;
  graderConfigOptions: GraderConfigOption[];
}) {
  const configId =
    graderBuild.graderConfigId ?? graderConfigOptions.find((option) => option.isSystemDefault)?.id ?? null;
  const { build } = graderBuild;
  return (
    <div className={styles.graderImageStatus} role="status">
      <span>Grader image</span>
      <ImageBuildStatusPill status={build?.status ?? null} />
      {build && configId !== null && (
        <Link href={`/teacher/grader-configs/${configId}/builds/${build.id}`}>
          {build.status === 'FAILED' ? 'Why it failed' : 'View log'}
        </Link>
      )}
    </div>
  );
}

export function StepEditForm({
  step,
  draft,
  error,
  isSaving,
  isDeleting = false,
  onDraftChange,
  onHtmlFileUpload,
  onCancel,
  onSave,
  onPublish,
  onSaveDraft,
  onDelete,
  graderConfigOptions = [],
  platformMaxUploadMb = null,
  graderBuild = null,
}: StepEditFormProps) {
  const isAutograde = step.gradingType?.type === 'AUTOGRADE';
  const isFileUpload = isFileSubmissionType(getStepSubmissionTypeName(step));
  return (
    <div className={styles.stepEditForm}>
      {error && (
        <div className={styles.editErrorAlert} role="alert">
          {error}
        </div>
      )}

      <div className={styles.editFormGrid}>
        <div className={styles.editFieldGroup}>
          <label className={styles.editLabel} htmlFor={`edit-title-${step.id}`}>
            Step Title
          </label>
          <input
            id={`edit-title-${step.id}`}
            className={styles.editInput}
            type="text"
            value={draft.title}
            onChange={(e) =>
              onDraftChange({ title: e.target.value })
            }
            placeholder={`Step ${step.order}`}
          />
        </div>

        <div className={styles.editFieldGroup}>
          <label className={styles.editLabel} htmlFor={`edit-pts-${step.id}`}>
            Points
          </label>
          <input
            id={`edit-pts-${step.id}`}
            className={styles.editInput}
            type="number"
            min="0"
            value={draft.points}
            onChange={(e) =>
              onDraftChange({ points: Number(e.target.value) })
            }
          />
        </div>

        {isAutograde && (
          <div className={styles.editFieldGroup}>
            <label className={styles.editLabel} htmlFor={`edit-grader-config-${step.id}`}>
              Grader Config
            </label>
            <GraderConfigSelect
              id={`edit-grader-config-${step.id}`}
              value={draft.graderConfigId}
              options={graderConfigOptions}
              onChange={(graderConfigId) => onDraftChange({ graderConfigId })}
              selectClassName={styles.editInput}
              manageHref="/teacher/grader-configs"
            />
            {graderBuild?.usesSetupImages && (
              <GraderImageStatus graderBuild={graderBuild} graderConfigOptions={graderConfigOptions} />
            )}
          </div>
        )}

        {isAutograde && (
          <div className={`${styles.editFieldGroup} ${styles.editFieldGroupFull}`}>
            <label className={styles.editLabel} htmlFor={`edit-build-command-${step.id}`}>
              Build command
            </label>
            <textarea
              id={`edit-build-command-${step.id}`}
              className={`${styles.editTextarea} ${styles.editTextareaShort}`}
              rows={2}
              value={draft.buildCommand ?? graderBuild?.buildCommand ?? ''}
              onChange={(e) => onDraftChange({ buildCommand: e.target.value })}
              placeholder="e.g. npm ci"
              spellCheck={false}
            />
            <span className={styles.unlimitedAttemptsHint}>
              Optional. Runs once per grader zip, with internet, inside your unpacked grader. Install
              dependencies or compile here; every run reuses the result.
            </span>
          </div>
        )}

        <div className={styles.editFieldGroup}>
          <label className={styles.editLabel} htmlFor={`edit-min-score-${step.id}`}>
            Minimum score to pass
          </label>
          <input
            id={`edit-min-score-${step.id}`}
            className={styles.editInput}
            type="number"
            min="0"
            max={draft.points}
            placeholder="0"
            value={draft.min_score ?? ''}
            onChange={(e) =>
              onDraftChange({
                min_score: e.target.value === '' ? null : Number(e.target.value),
              })
            }
          />
          <span className={styles.unlimitedAttemptsHint}>
            The next step unlocks at this score, or once the student uses every attempt.
          </span>
        </div>

        <div className={styles.editFieldGroup}>
          <label className={styles.editLabel}>
            Attempt Limits
          </label>
          <div className={styles.attemptsToggleWrapper}>
            <label className={styles.checkboxLabel}>
              <input
                type="checkbox"
                className={styles.checkbox}
                checked={draft.limitAttempts}
                onChange={(e) =>
                  onDraftChange({ limitAttempts: e.target.checked })
                }
              />
              <span>Limit number of attempts</span>
            </label>
            {draft.limitAttempts ? (
              <input
                id={`edit-attempts-${step.id}`}
                className={styles.editInput}
                type="number"
                min="1"
                required
                value={draft.max_attempts ?? 3}
                onChange={(e) =>
                  onDraftChange({ max_attempts: Number(e.target.value) })
                }
              />
            ) : (
              <span className={styles.unlimitedAttemptsHint}>
                Unlimited attempts allowed
              </span>
            )}
          </div>
        </div>

        {isFileUpload && (
          <div className={styles.editFieldGroup}>
            <label className={styles.editLabel} htmlFor={`edit-max-upload-${step.id}`}>
              Max Upload Size (MB)
            </label>
            <div className={styles.attemptsToggleWrapper}>
              <input
                id={`edit-max-upload-${step.id}`}
                className={styles.editInput}
                type="number"
                min="1"
                max={platformMaxUploadMb ?? undefined}
                required
                value={draft.max_upload_mb}
                onChange={(e) =>
                  onDraftChange({ max_upload_mb: Number(e.target.value) })
                }
              />
              {platformMaxUploadMb != null && (
                <span className={styles.unlimitedAttemptsHint}>
                  Up to {platformMaxUploadMb} MB
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      <div className={styles.editFieldGroup}>
        <label className={styles.editLabel}>Instructions Format</label>
        <div className={styles.contentTypeToggle} role="tablist" aria-label="Instructions format">
          <button
            type="button"
            className={`${styles.contentTypeBtn} ${draft.contentType === 'RICH_TEXT'
                ? styles.contentTypeBtnActive
                : ''
              }`}
            onClick={() =>
              onDraftChange({ contentType: 'RICH_TEXT' })
            }
            role="tab"
            aria-selected={draft.contentType === 'RICH_TEXT'}
          >
            Rich Text (TipTap JSON)
          </button>
          <button
            type="button"
            className={`${styles.contentTypeBtn} ${draft.contentType === 'HTML'
                ? styles.contentTypeBtnActive
                : ''
              }`}
            onClick={() =>
              onDraftChange({ contentType: 'HTML' })
            }
            role="tab"
            aria-selected={draft.contentType === 'HTML'}
          >
            Full-Page HTML
          </button>
        </div>
      </div>

      {draft.contentType === 'RICH_TEXT' ? (
        <div className={styles.editFieldGroup}>
          <label className={styles.editLabel}>Instructions (Rich Text)</label>
          <RichTextEditor
            initialContent={draft.step_json}
            onChange={(json) =>
              onDraftChange({ step_json: json })
            }
            placeholder="Type rich text instructions for students..."
            minHeight="200px"
            maxHeight="400px"
          />
        </div>
      ) : (
        <div className={styles.editFieldGroup}>
          <label className={styles.editLabel}>
            Instructions (Full-Page HTML)
          </label>
          <div className={styles.htmlUploadSection}>
            <div className={styles.htmlUploadBox}>
              <input
                id={`edit-html-file-${step.id}`}
                type="file"
                accept=".html,.htm"
                style={{ display: 'none' }}
                onChange={onHtmlFileUpload}
              />
              <div className={styles.htmlUploadActions}>
                <button
                  type="button"
                  className={styles.htmlUploadBtn}
                  onClick={() =>
                    document.getElementById(`edit-html-file-${step.id}`)?.click()
                  }
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="17 8 12 3 7 8" />
                    <line x1="12" y1="3" x2="12" y2="15" />
                  </svg>
                  <span>Upload / Replace HTML File</span>
                </button>
              </div>
            </div>

            <div className={styles.editFieldGroup}>
              <label className={styles.editLabel} htmlFor={`edit-html-${step.id}`}>
                Raw HTML / Markdown Code
              </label>
              <textarea
                id={`edit-html-${step.id}`}
                className={styles.editTextarea}
                rows={6}
                value={draft.step_html}
                onChange={(e) =>
                  onDraftChange({ step_html: e.target.value })
                }
                placeholder="Type HTML document or raw markdown for students..."
              />
            </div>

            {/* Live preview for teacher */}
            <div className={styles.htmlPreviewContainer}>
              <div className={styles.htmlPreviewHeader}>
                <div className={styles.htmlPreviewTitle}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                  <span>Live Preview (Student View)</span>
                </div>
                <span className={styles.htmlPreviewBadge}>Isolated Frame</span>
              </div>
              <div className={styles.htmlPreviewBody}>
                <HtmlViewer
                  html={draft.step_html}
                  fallbackText="Upload an HTML file or enter code to preview."
                  minHeight="200px"
                  maxHeight="360px"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      <div className={styles.editActionsRow}>
        {onDelete && (
          <button
            type="button"
            className={styles.deleteStepBtn}
            onClick={onDelete}
            disabled={isSaving || isDeleting}
            title="Delete this step"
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
              aria-hidden="true"
            >
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
              <line x1="10" y1="11" x2="10" y2="17" />
              <line x1="14" y1="11" x2="14" y2="17" />
            </svg>
            <span>{isDeleting ? 'Deleting...' : 'Delete Step'}</span>
          </button>
        )}

        <div className={styles.editActionsRight}>
          {onSaveDraft && (
            <button
              type="button"
              className={styles.saveDraftStepBtn}
              onClick={onSaveDraft}
              disabled={isSaving || isDeleting}
            >
              {isSaving ? 'Saving...' : 'Save as draft'}
            </button>
          )}
          <button
            type="button"
            className={styles.cancelStepBtn}
            onClick={onCancel}
            disabled={isSaving || isDeleting}
          >
            Cancel
          </button>
          <button
            type="button"
            className={styles.saveStepBtn}
            onClick={step.isDraft ? (onPublish ?? onSave) : onSave}
            disabled={isSaving || isDeleting}
          >
            {isSaving
              ? step.isDraft
                ? 'Publishing...'
                : 'Saving...'
              : step.isDraft
              ? 'Publish'
              : 'Save Step'}
          </button>
        </div>
      </div>
    </div>
  );
}
