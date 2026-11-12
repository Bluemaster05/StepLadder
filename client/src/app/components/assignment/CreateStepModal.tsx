'use client';

import React, { useEffect, useRef } from 'react';
import { RichTextEditor } from '@/app/components/rich-text';
import { HtmlViewer } from '@/app/components/html-viewer';
import type { CreateStepFormState } from './types';
import { GraderConfigSelect } from '@/app/components/grader-configs/GraderConfigSelect';
import { NumberSpinner } from '@/app/components/number-spinner';
import styles from './CreateStepModal.module.css';

export interface CreateStepModalProps {
  isOpen: boolean;
  onClose: () => void;
  form: CreateStepFormState;
}

export function CreateStepModal({ isOpen, onClose, form }: CreateStepModalProps) {
  const {
    title,
    setTitle,
    order,
    points,
    setPoints,
    minScore,
    setMinScore,
    limitAttempts,
    setLimitAttempts,
    maxAttempts,
    setMaxAttempts,
    maxUploadMb,
    setMaxUploadMb,
    platformMaxUploadMb,
    isFileUpload,
    submissionTypes,
    gradingTypes,
    submissionTypeId,
    setSubmissionTypeId,
    gradingTypeId,
    setGradingTypeId,
    completionCriterion,
    setCompletionCriterion,
    unlockedAttempts,
    setUnlockedAttempts,
    contentType,
    setContentType,
    richTextJson,
    setRichTextJson,
    htmlContent,
    setHtmlContent,
    uploadedHtmlFileName,
    setUploadedHtmlFileName,
    showRawHtmlTextarea,
    setShowRawHtmlTextarea,
    autogradeFile,
    setAutogradeFile,
    graderConfigId,
    setGraderConfigId,
    buildCommand,
    setBuildCommand,
    graderConfigOptions,
    isAutograde,
    isSubmitting,
    errorMessage,
    handleHtmlFileUpload,
    clearHtmlFile,
    handleSubmit,
    handleSaveAsDraft,
  } = form;

  const htmlFileInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Handle escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  const handleClearHtmlFile = () => {
    clearHtmlFile();
    if (htmlFileInputRef.current) {
      htmlFileInputRef.current.value = '';
    }
  };

  return (
    <div
      className={styles.backdrop}
      onClick={handleBackdropClick}
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-step-title"
    >
      <div className={styles.modalContainer}>
        {/* Close Button */}
        <button
          type="button"
          className={styles.closeButton}
          onClick={onClose}
          aria-label="Close modal"
          title="Close (Esc)"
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

        {/* Title Row with Horizontal Underline */}
        <div className={styles.titleRow}>
          <h2 id="create-step-title" className={styles.modalTitle}>
            Create Step
          </h2>
          <div className={styles.titleLine} />
        </div>

        {/* Error Alert */}
        {errorMessage && (
          <div className={styles.errorMessage} role="alert">
            {errorMessage}
          </div>
        )}

        {/* Form */}
        <form className={styles.form} onSubmit={handleSubmit}>
          {/* Row 1: Step Title */}
          <div className={styles.fieldGroup}>
            <label className={styles.label} htmlFor="step-title-input">
              <span>Step Title<span className={styles.requiredStar}>*</span></span>
            </label>
            <input
              id="step-title-input"
              className={styles.input}
              type="text"
              required
              placeholder={`Step ${order}: Introduction`}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
            />
          </div>

          {/* Row 2: Points & Minimum Score to Pass */}
          <div className={styles.formRowTwoCol}>
            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="step-points-input">
                <span>Points<span className={styles.requiredStar}>*</span></span>
              </label>
              <NumberSpinner
                id="step-points-input"
                min={0}
                required
                value={points}
                onChange={(val) => setPoints(val ?? 0)}
                aria-label="Step points"
              />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="step-min-score-input">
                <span>Minimum score to pass</span>
              </label>
              <NumberSpinner
                id="step-min-score-input"
                min={0}
                max={points}
                placeholder="0"
                allowNull
                value={minScore}
                onChange={(val) => setMinScore(val)}
                aria-label="Minimum score to pass"
              />
            </div>
          </div>

          {/* Row 2b: Attempt Limits */}
          <div className={styles.fieldGroup}>
            <label className={styles.label}>
              <span>Attempt Limits</span>
            </label>
            <div className={styles.attemptsToggleWrapper}>
              <label className={styles.checkboxLabel}>
                <input
                  type="checkbox"
                  className={styles.checkbox}
                  checked={limitAttempts}
                  onChange={(e) => setLimitAttempts(e.target.checked)}
                />
                <span>Limit number of attempts</span>
              </label>
              {limitAttempts ? (
                <input
                  id="step-attempts-input"
                  className={styles.input}
                  type="number"
                  min="1"
                  required
                  value={maxAttempts}
                  onChange={(e) => setMaxAttempts(Number(e.target.value))}
                />
              ) : (
                <span className={styles.unlimitedAttemptsHint}>
                  Unlimited attempts allowed
                </span>
              )}
            </div>
          </div>

          {/* Row 3: Submission Type & Grading Type */}
          <div className={styles.formRowTwoCol}>
            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="step-submission-type">
                <span>Submission Format<span className={styles.requiredStar}>*</span></span>
              </label>
              <select
                id="step-submission-type"
                className={styles.select}
                value={submissionTypeId ?? ''}
                onChange={(e) => setSubmissionTypeId(Number(e.target.value))}
              >
                {submissionTypes.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.type === 'RichText'
                      ? 'Rich Text Response'
                      : st.type === 'PlainText'
                      ? 'Plain Text Response'
                      : st.type === 'FileUpload'
                      ? 'Code / File Upload'
                      : 'None (No Submission Required)'}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="step-grading-type">
                <span>Grading Mode<span className={styles.requiredStar}>*</span></span>
              </label>
              <select
                id="step-grading-type"
                className={styles.select}
                value={gradingTypeId ?? ''}
                onChange={(e) => setGradingTypeId(Number(e.target.value))}
              >
                {gradingTypes.map((gt) => (
                  <option key={gt.id} value={gt.id}>
                    {gt.type === 'CHECKOFF'
                      ? 'Manual Checkoff'
                      : gt.type === 'AUTOGRADE'
                      ? 'Autograde (Test Runner)'
                      : 'None / Ungraded'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Upload size limit (file upload steps only) */}
          {isFileUpload && (
            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="step-max-upload-input">
                <span>Max Upload Size (MB)</span>
              </label>
              <div className={styles.attemptsToggleWrapper}>
                <input
                  id="step-max-upload-input"
                  className={styles.input}
                  type="number"
                  min="1"
                  max={platformMaxUploadMb ?? undefined}
                  required
                  value={maxUploadMb}
                  onChange={(e) => setMaxUploadMb(Number(e.target.value))}
                />
                {platformMaxUploadMb != null && (
                  <span className={styles.unlimitedAttemptsHint}>
                    Up to {platformMaxUploadMb} MB
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Optional Autograde File Upload (if AUTOGRADE selected) */}
          {isAutograde && (
            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="step-autograde-file">
                <span>Autograde Test Suite (.zip)<span className={styles.requiredStar}>*</span></span>
              </label>
              <div className={styles.fileInputWrapper}>
                <input
                  ref={fileInputRef}
                  id="step-autograde-file"
                  type="file"
                  accept=".zip,.tar,.gz"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) setAutogradeFile(file);
                  }}
                />
                <button
                  type="button"
                  className={styles.fileSelectBtn}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="17 8 12 3 7 8" />
                    <line x1="12" y1="3" x2="12" y2="15" />
                  </svg>
                  <span>{autogradeFile ? 'Change File' : 'Select ZIP File'}</span>
                </button>
                <span className={styles.fileNameDisplay}>
                  {autogradeFile ? autogradeFile.name : 'No test suite file chosen'}
                </span>
              </div>
            </div>
          )}

          {isAutograde && (
            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="step-grader-config">
                <span>Grader Config</span>
              </label>
              <GraderConfigSelect
                id="step-grader-config"
                value={graderConfigId}
                options={graderConfigOptions}
                onChange={setGraderConfigId}
                selectClassName={styles.select}
                manageHref="/teacher/grader-configs"
              />
              <label className={styles.label} htmlFor="step-build-command">
                <span>Build command</span>
              </label>
              <textarea
                id="step-build-command"
                className={styles.htmlTextarea}
                rows={2}
                value={buildCommand}
                onChange={(e) => setBuildCommand(e.target.value)}
                placeholder="e.g. npm ci"
                spellCheck={false}
              />
              <span className={styles.unlimitedAttemptsHint}>
                Optional. Runs once per grader zip, with internet, inside your unpacked grader.
                Install dependencies or compile here; every run reuses the result.
              </span>
            </div>
          )}

          {/* Row 4: Completion Criterion */}
          <div className={styles.formRowTwoCol}>
            <div className={styles.fieldGroup}>
              <label className={styles.label} htmlFor="step-completion-criterion">
                <span>Unlock / Completion Rule</span>
              </label>
              <select
                id="step-completion-criterion"
                className={styles.select}
                value={completionCriterion}
                onChange={(e) =>
                  setCompletionCriterion(
                    e.target.value as 'MANUAL_CHECKOFF' | 'ATTEMPT_THRESHOLD'
                  )
                }
              >
                <option value="MANUAL_CHECKOFF">Manual Checkoff / Passing Grade</option>
                <option value="ATTEMPT_THRESHOLD">Unlock Next Step After Attempt Threshold</option>
              </select>
            </div>

            {completionCriterion === 'ATTEMPT_THRESHOLD' && (
              <div className={styles.fieldGroup}>
                <label className={styles.label} htmlFor="step-unlocked-attempts">
                  <span>Threshold Attempts</span>
                </label>
                <input
                  id="step-unlocked-attempts"
                  className={styles.input}
                  type="number"
                  min="1"
                  value={unlockedAttempts}
                  onChange={(e) => setUnlockedAttempts(Number(e.target.value))}
                />
              </div>
            )}
          </div>

          {/* Instructions Format & Editor */}
          <div className={styles.fieldGroup}>
            <label className={styles.label}>Instructions Format</label>
            <div className={styles.contentTypeToggle} role="tablist" aria-label="Instructions format">
              <button
                type="button"
                className={`${styles.contentTypeBtn} ${
                  contentType === 'RICH_TEXT' ? styles.contentTypeBtnActive : ''
                }`}
                onClick={() => setContentType('RICH_TEXT')}
                role="tab"
                aria-selected={contentType === 'RICH_TEXT'}
              >
                Rich Text (TipTap JSON)
              </button>
              <button
                type="button"
                className={`${styles.contentTypeBtn} ${
                  contentType === 'HTML' ? styles.contentTypeBtnActive : ''
                }`}
                onClick={() => setContentType('HTML')}
                role="tab"
                aria-selected={contentType === 'HTML'}
              >
                Full-Page HTML
              </button>
            </div>
          </div>

          {/* Instructions Content Input */}
          {contentType === 'RICH_TEXT' ? (
            <div className={styles.fieldGroup}>
              <label className={styles.label}>Step Instructions (Rich Text)</label>
              <RichTextEditor
                initialContent={richTextJson}
                onChange={(json) => setRichTextJson(json)}
                placeholder="Write clear instructions, format text, add code blocks or paste images..."
                minHeight="180px"
                maxHeight="320px"
              />
            </div>
          ) : (
            <div className={styles.fieldGroup}>
              <label className={styles.label}>
                <span>Step Instructions (Full-Page HTML)</span>
              </label>

              <div className={styles.htmlUploadSection}>
                <div className={styles.htmlUploadBox}>
                  <input
                    ref={htmlFileInputRef}
                    id="step-html-file-upload"
                    type="file"
                    accept=".html,.htm"
                    style={{ display: 'none' }}
                    onChange={handleHtmlFileUpload}
                  />

                  <div className={styles.htmlUploadActions}>
                    <button
                      type="button"
                      className={styles.htmlUploadBtn}
                      onClick={() => htmlFileInputRef.current?.click()}
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                        <polyline points="17 8 12 3 7 8" />
                        <line x1="12" y1="3" x2="12" y2="15" />
                      </svg>
                      <span>{uploadedHtmlFileName ? 'Replace HTML File' : 'Upload HTML File'}</span>
                    </button>

                    {uploadedHtmlFileName ? (
                      <div className={styles.uploadedFileTag}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="16 18 22 12 16 6" />
                          <polyline points="8 6 2 12 8 18" />
                        </svg>
                        <span className={styles.uploadedFileName}>{uploadedHtmlFileName}</span>
                        <button
                          type="button"
                          className={styles.clearFileBtn}
                          onClick={handleClearHtmlFile}
                          title="Remove uploaded HTML file"
                          aria-label="Remove uploaded HTML file"
                        >
                          ✕
                        </button>
                      </div>
                    ) : (
                      <span className={styles.htmlUploadPrompt}>
                        Upload a .html file to render full instructions for students.
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    className={styles.htmlRawToggleBtn}
                    onClick={() => setShowRawHtmlTextarea((prev) => !prev)}
                  >
                    {showRawHtmlTextarea ? 'Hide Raw HTML' : 'View / Edit Raw HTML'}
                  </button>
                </div>

                {showRawHtmlTextarea && (
                  <div className={styles.rawHtmlContainer}>
                    <textarea
                      id="create-step-html"
                      className={styles.htmlTextarea}
                      rows={6}
                      value={htmlContent}
                      onChange={(e) => {
                        setHtmlContent(e.target.value);
                        if (uploadedHtmlFileName) {
                          setUploadedHtmlFileName(null);
                        }
                      }}
                      placeholder="Type HTML document or paste raw code for students..."
                    />
                  </div>
                )}

                {/* Live Preview for Teacher */}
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
                      html={htmlContent}
                      fallbackText="No HTML uploaded yet. Upload a .html file above to preview how it will appear to students."
                      minHeight="220px"
                      maxHeight="360px"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Actions (Save as draft, Cancel & Create) */}
          <div className={styles.modalActions}>
            <button
              type="button"
              className={styles.saveAsDraftBtn}
              onClick={handleSaveAsDraft}
              disabled={isSubmitting}
            >
              Save as draft
            </button>
            <button
              type="button"
              className={styles.cancelButton}
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={styles.createButton}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Creating Step...' : 'Create Step'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
