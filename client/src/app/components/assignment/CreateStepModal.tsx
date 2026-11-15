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

function pointsLabel(n: number): string {
  return `${n} ${n === 1 ? 'point' : 'points'}`;
}

/** Plain-language summary of how this step is scored, shown under the points inputs. */
function describeScoring(
  points: number,
  minScore: number | null,
  isUngraded: boolean,
  maxAttempts: number | null
): string {
  if (isUngraded) {
    return `Ungraded. Students get all ${pointsLabel(points)} once they complete the step.`;
  }
  const attemptsNote =
    maxAttempts != null ? ` Using all ${maxAttempts} attempts also moves them on, whatever their score.` : '';
  if (points <= 0) {
    return `This step is worth 0 points, so it will not count toward the assignment grade.${attemptsNote}`;
  }
  if (minScore == null || minScore <= 0) {
    return `Students can earn up to ${pointsLabel(points)}. Any graded attempt passes the step.${attemptsNote}`;
  }
  const percent = Math.round((Math.min(minScore, points) / points) * 100);
  return `Students can earn up to ${pointsLabel(points)}. They need at least ${minScore} (${percent}%) to pass and unlock the next step.${attemptsNote}`;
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

  const isUngraded = gradingTypes.find((g) => g.id === gradingTypeId)?.type === 'NONE';
  const passPercent =
    !isUngraded && points > 0 && minScore != null && minScore > 0
      ? Math.min(100, (minScore / points) * 100)
      : 0;

  return (
    <div
      className={styles.backdrop}
      onClick={handleBackdropClick}
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-step-title"
    >
      <div className={styles.modalContainer}>
        {/* Header */}
        <header className={styles.header}>
          <div>
            <p className={styles.eyebrow}>Step {order}</p>
            <h2 id="create-step-title" className={styles.modalTitle}>
              Create step
            </h2>
          </div>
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
        </header>

        <form className={styles.form} onSubmit={handleSubmit}>
          <div className={styles.body}>
            {errorMessage && (
              <div className={styles.errorMessage} role="alert">
                {errorMessage}
              </div>
            )}

            {/* Basics */}
            <section className={styles.section}>
              <div className={styles.fieldGroup}>
                <label className={styles.label} htmlFor="step-title-input">
                  Step title<span className={styles.requiredStar} aria-hidden="true">*</span>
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
            </section>

            {/* Submission & grading */}
            <section className={styles.section} aria-labelledby="section-submission">
              <h3 id="section-submission" className={styles.sectionTitle}>
                Submission and grading
              </h3>
              <div className={styles.formRowTwoCol}>
                <div className={styles.fieldGroup}>
                  <label className={styles.label} htmlFor="step-submission-type">
                    What students submit<span className={styles.requiredStar} aria-hidden="true">*</span>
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
                          ? 'Rich text response'
                          : st.type === 'PlainText'
                          ? 'Plain text response'
                          : st.type === 'FileUpload'
                          ? 'Code upload (.zip)'
                          : st.type === 'File'
                          ? 'File upload (image, PDF, document, zip...)'
                          : 'Nothing (no submission)'}
                      </option>
                    ))}
                  </select>
                </div>

                <div className={styles.fieldGroup}>
                  <label className={styles.label} htmlFor="step-grading-type">
                    How it is graded<span className={styles.requiredStar} aria-hidden="true">*</span>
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
                          ? 'Manual checkoff'
                          : gt.type === 'AUTOGRADE'
                          ? 'Autograde (test runner)'
                          : 'Ungraded'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {isFileUpload && (
                <div className={styles.fieldGroup}>
                  <label className={styles.label} htmlFor="step-max-upload-input">
                    Max upload size
                  </label>
                  <div className={styles.inlineField}>
                    <input
                      id="step-max-upload-input"
                      className={`${styles.input} ${styles.inputShort}`}
                      type="number"
                      min="1"
                      max={platformMaxUploadMb ?? undefined}
                      required
                      value={maxUploadMb}
                      onChange={(e) => setMaxUploadMb(Number(e.target.value))}
                    />
                    <span className={styles.unit}>MB</span>
                    {platformMaxUploadMb != null && (
                      <span className={styles.hint}>Up to {platformMaxUploadMb} MB</span>
                    )}
                  </div>
                </div>
              )}

              {isAutograde && (
                <div className={styles.formRowTwoCol}>
                  <div className={styles.fieldGroup}>
                    <label className={styles.label} htmlFor="step-autograde-file">
                      Test suite (.zip)<span className={styles.requiredStar} aria-hidden="true">*</span>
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
                        <span>{autogradeFile ? 'Change file' : 'Choose file'}</span>
                      </button>
                      <span className={styles.fileNameDisplay}>
                        {autogradeFile ? autogradeFile.name : 'No file chosen'}
                      </span>
                    </div>
                  </div>

                  <div className={styles.fieldGroup}>
                    <label className={styles.label} htmlFor="step-grader-config">
                      Grader config
                    </label>
                    <GraderConfigSelect
                      id="step-grader-config"
                      value={graderConfigId}
                      options={graderConfigOptions}
                      onChange={setGraderConfigId}
                      selectClassName={styles.select}
                      manageHref="/teacher/grader-configs"
                    />
                  </div>

                  <div className={styles.fieldGroup}>
                    <label className={styles.label} htmlFor="step-build-command">
                      Build command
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
                    <span className={styles.hint}>
                      Optional. Runs once per grader zip, with internet, inside your unpacked grader.
                      Install dependencies or compile here; every run reuses the result.
                    </span>
                  </div>
                </div>
              )}
            </section>

            {/* Points */}
            <section className={styles.section} aria-labelledby="section-points">
              <h3 id="section-points" className={styles.sectionTitle}>
                Points
              </h3>
              <div className={styles.pointsPanel}>
                <div className={styles.pointsInputs}>
                  <div className={styles.fieldGroup}>
                    <label className={styles.label} htmlFor="step-points-input">
                      Worth<span className={styles.requiredStar} aria-hidden="true">*</span>
                    </label>
                    <div className={styles.inlineField}>
                      <NumberSpinner
                        id="step-points-input"
                        min={0}
                        required
                        value={points}
                        onChange={(val) => setPoints(val ?? 0)}
                        aria-label="Step points"
                      />
                      <span className={styles.unit}>points</span>
                    </div>
                    <span className={styles.hint}>Most a student can earn on this step.</span>
                  </div>

                  <div className={styles.fieldGroup}>
                    <label className={styles.label} htmlFor="step-min-score-input">
                      Passing score
                    </label>
                    <div className={styles.inlineField}>
                      <NumberSpinner
                        id="step-min-score-input"
                        min={0}
                        max={points}
                        placeholder="0"
                        allowNull
                        disabled={isUngraded}
                        value={minScore}
                        onChange={(val) => setMinScore(val)}
                        aria-label="Minimum score to pass"
                      />
                      <span className={styles.unit}>of {points}</span>
                    </div>
                    <span className={styles.hint}>
                      {isUngraded ? 'Not used for ungraded steps.' : 'Leave at 0 to pass with any grade.'}
                    </span>
                  </div>
                </div>

                <div
                  className={styles.scoreBar}
                  aria-hidden="true"
                >
                  <span className={styles.scoreBarFail} style={{ width: `${passPercent}%` }} />
                  {passPercent > 0 && (
                    <span className={styles.scoreBarMarker} style={{ left: `${passPercent}%` }} />
                  )}
                </div>
                <div className={styles.scoreScale} aria-hidden="true">
                  <span>0</span>
                  {passPercent > 8 && passPercent < 92 && (
                    <span className={styles.scorePassLabel} style={{ left: `${passPercent}%` }}>
                      pass {minScore}
                    </span>
                  )}
                  <span>{points}</span>
                </div>

                <p className={styles.pointsSummary} aria-live="polite">
                  {describeScoring(points, minScore, isUngraded, limitAttempts ? maxAttempts : null)}
                </p>
              </div>
            </section>

            {/* Attempts & unlocking */}
            <section className={styles.section} aria-labelledby="section-attempts">
              <h3 id="section-attempts" className={styles.sectionTitle}>
                Attempts and unlocking
              </h3>
              <div className={styles.formRowTwoCol}>
                <div className={styles.fieldGroup}>
                  <span className={styles.label}>Attempt limit</span>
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
                    <div className={styles.inlineField}>
                      <input
                        id="step-attempts-input"
                        className={`${styles.input} ${styles.inputShort}`}
                        type="number"
                        min="1"
                        required
                        aria-label="Maximum attempts"
                        value={maxAttempts}
                        onChange={(e) => setMaxAttempts(Number(e.target.value))}
                      />
                      <span className={styles.unit}>attempts</span>
                    </div>
                  ) : (
                    <span className={styles.hint}>Unlimited attempts</span>
                  )}
                </div>

                <div className={styles.unlockRule}>
                  <span className={styles.label}>Next step unlocks when</span>
                  <ul className={styles.unlockList}>
                    <li>
                      {isUngraded
                        ? 'the student completes this step'
                        : minScore != null && minScore > 0
                        ? `the student scores at least ${minScore} of ${points}`
                        : 'the student gets any grade'}
                    </li>
                    {limitAttempts && <li>or the student uses all {maxAttempts} attempts</li>}
                  </ul>
                  <span className={styles.hint}>Applies when the assignment&apos;s steps are sequential.</span>
                </div>
              </div>
            </section>

            {/* Instructions */}
            <section className={styles.section} aria-labelledby="section-instructions">
              <div className={styles.sectionHeaderRow}>
                <h3 id="section-instructions" className={styles.sectionTitle}>
                  Instructions
                </h3>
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
                    Rich text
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
                    Full-page HTML
                  </button>
                </div>
              </div>

              {contentType === 'RICH_TEXT' ? (
                <RichTextEditor
                  initialContent={richTextJson}
                  onChange={(json) => setRichTextJson(json)}
                  placeholder="Write clear instructions, format text, add code blocks or paste images..."
                  minHeight="180px"
                  maxHeight="320px"
                />
              ) : (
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
                        <span>{uploadedHtmlFileName ? 'Replace HTML file' : 'Upload HTML file'}</span>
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
                        <span className={styles.hint}>
                          Upload a .html file to show full instructions to students.
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      className={styles.htmlRawToggleBtn}
                      onClick={() => setShowRawHtmlTextarea((prev) => !prev)}
                    >
                      {showRawHtmlTextarea ? 'Hide raw HTML' : 'View / edit raw HTML'}
                    </button>
                  </div>

                  {showRawHtmlTextarea && (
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
                  )}

                  <div className={styles.htmlPreviewContainer}>
                    <div className={styles.htmlPreviewHeader}>
                      <div className={styles.htmlPreviewTitle}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                        <span>Preview (student view)</span>
                      </div>
                    </div>
                    <HtmlViewer
                      html={htmlContent}
                      fallbackText="No HTML uploaded yet. Upload a .html file above to preview how it will appear to students."
                      minHeight="220px"
                      maxHeight="360px"
                    />
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Footer actions */}
          <div className={styles.modalActions}>
            <button
              type="button"
              className={styles.saveAsDraftBtn}
              onClick={handleSaveAsDraft}
              disabled={isSubmitting}
            >
              Save as draft
            </button>
            <div className={styles.actionsRight}>
              <button
                type="button"
                className={styles.cancelButton}
                onClick={onClose}
                disabled={isSubmitting}
              >
                Cancel
              </button>
              <button type="submit" className={styles.createButton} disabled={isSubmitting}>
                {isSubmitting ? 'Creating step...' : 'Create step'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
