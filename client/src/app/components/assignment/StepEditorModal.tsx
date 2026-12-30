'use client';

import { useEffect, useRef, type KeyboardEvent } from 'react';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutlineOutlined';
import { ContentEditor } from '@/app/components/content-editor';
import { GraderConfigFacts } from '@/app/components/grader-configs/GraderConfigFacts';
import { PLAYGROUND_PATH } from '@/app/components/playground/types';
import { GraderConfigSelect } from '@/app/components/grader-configs/GraderConfigSelect';
import { SimilaritySettings } from './SimilaritySettings';
import { SubmissionTimingSettings } from './SubmissionTimingSettings';
import { NumberSpinner } from '@/app/components/number-spinner';
import { ImageBuildStatusPill } from '@/app/components/grading-runs/ImageBuildStatusPill';
import Link from 'next/link';
import { AssignmentResources, type AttachmentManageProps } from './AssignmentResources';
import {
  MAX_STEP_TITLE_LENGTH,
  STEP_EDITOR_TABS,
  type AttachmentsState,
  type StepEditorFormState,
  type StepEditorTab,
} from './types';
import { ScrollableTabList } from '@/app/components/scrollable-tabs';
import { InfoTip, TruncatedText } from '@/app/components/tooltip';
import styles from './StepEditorModal.module.css';

export interface StepEditorModalProps {
  isOpen: boolean;
  form: StepEditorFormState;
  /** The step's files and links (empty until the step is first saved). */
  attachments: AttachmentsState;
  /** Adding a file or link to a step that isn't saved yet saves it as a draft first. */
  manageAttachments: AttachmentManageProps;
  /** Asks to delete the saved step. */
  onDelete?: () => void;
  /** Another dialog is open on top (e.g. the delete confirmation), so Escape is its. */
  isCovered?: boolean;
  /** Opens the files inside the saved test suite. */
  onBrowseTestSuite?: () => void;
}

function submissionTypeLabel(type: string): string {
  switch (type) {
    case 'RichText':
      return 'Rich text response';
    case 'PlainText':
      return 'Plain text response';
    case 'FileUpload':
      return 'Code upload (.zip)';
    case 'File':
      return 'File upload (image, PDF, document, zip...)';
    default:
      return 'Nothing (no submission)';
  }
}

function gradingTypeLabel(type: string): string {
  return type === 'CHECKOFF' ? 'Manual checkoff' : type === 'AUTOGRADE' ? 'Autograde (test runner)' : 'Ungraded';
}

function savedAtLabel(date: Date): string {
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/**
 * The step editor: a step's settings split into tabs that can be visited in any order.
 * "Save draft" works at any time; the publish button turns on once nothing is missing.
 * Clicking outside does nothing, and closing with unsaved changes asks first.
 */
export function StepEditorModal({
  isOpen,
  form,
  attachments,
  manageAttachments,
  onDelete,
  isCovered = false,
  onBrowseTestSuite,
}: StepEditorModalProps) {
  const {
    stepId,
    isDraft,
    order,
    activeTab,
    setActiveTab,
    title,
    setTitle,
    submissionTypes,
    gradingTypes,
    submissionTypeId,
    setSubmissionTypeId,
    gradingTypeId,
    setGradingTypeId,
    isAutograde,
    isUngraded,
    isFileUpload,
    autogradeFile,
    setAutogradeFile,
    savedGradingFileName,
    graderConfigId,
    setGraderConfigId,
    graderConfigOptions,
    graderBuild,
    graderState,
    singleContainer,
    setSingleContainer,
    isGraderChanged,
    buildCommand,
    setBuildCommand,
    maxUploadMb,
    setMaxUploadMb,
    platformMaxUploadMb,
    points,
    setPoints,
    minScore,
    setMinScore,
    limitAttempts,
    setLimitAttempts,
    maxAttempts,
    setMaxAttempts,
    gradePolicy,
    setGradePolicy,
    instructions,
    setInstructions,
    gradingNotes,
    setGradingNotes,
    missing,
    isDirty,
    isSaving,
    savingAs,
    errorMessage,
    lastSavedAt,
    saveDraft,
    publish,
    requestClose,
    isConfirmingClose,
    cancelClose,
    discardAndClose,
    saveAndClose,
  } = form;

  const fileInputRef = useRef<HTMLInputElement>(null);
  const tabRefs = useRef<Partial<Record<StepEditorTab, HTMLButtonElement | null>>>({});

  // Escape asks before closing when there are unsaved changes
  useEffect(() => {
    if (!isOpen || isCovered) return;
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) requestClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isCovered, requestClose]);

  if (!isOpen) return null;

  const isNew = stepId === null;
  const defaultConfigId = graderConfigOptions.find((option) => option.isSystemDefault)?.id ?? null;
  const chosenConfig = graderConfigOptions.find((option) => option.id === (graderConfigId ?? defaultConfigId));
  const isReady = missing.length === 0;
  const missingByTab = (tab: StepEditorTab) => missing.filter((m) => m.tab === tab).length;
  const allowsManyAttempts = !isUngraded && !(limitAttempts && maxAttempts === 1);
  const publishLabel = isNew ? 'Create step' : isDraft ? 'Publish step' : 'Save step';
  const passPercent =
    !isUngraded && points > 0 && minScore != null && minScore > 0 ? Math.min(100, (minScore / points) * 100) : 0;

  // Arrow keys move between tabs, as in a standard tab list
  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const delta = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!delta) return;
    e.preventDefault();
    const next = STEP_EDITOR_TABS[(index + delta + STEP_EDITOR_TABS.length) % STEP_EDITOR_TABS.length];
    setActiveTab(next.id);
    tabRefs.current[next.id]?.focus();
  };

  const saveStatus = lastSavedAt
    ? isDirty
      ? 'Unsaved changes'
      : `Draft saved at ${savedAtLabel(lastSavedAt)}`
    : isNew
      ? 'Not saved yet'
      : isDirty
        ? 'Unsaved changes'
        : 'No changes';

  return (
    <div className={styles.backdrop} role="presentation">
      <div
        className={styles.modalContainer}
        role="dialog"
        aria-modal="true"
        aria-labelledby="step-editor-title"
      >
        <header className={styles.header}>
          <div>
            <p className={styles.eyebrow}>
              Step {order}
              {isDraft && <span className={styles.draftTag}>Draft</span>}
            </p>
            <h2 id="step-editor-title" className={styles.modalTitle}>
              {isNew ? 'Create step' : isDraft ? 'Finish draft step' : 'Edit step'}
            </h2>
          </div>
          <button
            type="button"
            className={styles.closeButton}
            onClick={requestClose}
            aria-label="Close"
            title="Close (Esc)"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </header>

        <ScrollableTabList className={styles.tabList} aria-label="Step sections">
          {STEP_EDITOR_TABS.map((tab, index) => {
            const count = missingByTab(tab.id);
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                type="button"
                role="tab"
                id={`step-tab-${tab.id}`}
                aria-selected={isActive}
                aria-controls={`step-panel-${tab.id}`}
                tabIndex={isActive ? 0 : -1}
                className={`${styles.tab} ${isActive ? styles.tabActive : ''}`}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, index)}
              >
                {tab.label}
                {count > 0 && (
                  <span className={styles.tabMissing} title={`${count} still needed`}>
                    <span className={styles.visuallyHidden}>, {count} still needed</span>
                  </span>
                )}
              </button>
            );
          })}
        </ScrollableTabList>

        <form
          className={styles.form}
          onSubmit={(e) => {
            e.preventDefault();
            void publish();
          }}
        >
          <div
            className={styles.body}
            role="tabpanel"
            id={`step-panel-${activeTab}`}
            aria-labelledby={`step-tab-${activeTab}`}
          >
            {errorMessage && (
              <div className={styles.errorMessage} role="alert">
                {errorMessage}
              </div>
            )}

            {activeTab === 'basics' && (
              <>
                <section className={styles.section}>
                  <div className={styles.fieldGroup}>
                    <label className={styles.label} htmlFor="step-title-input">
                      Step title<span className={styles.requiredStar} aria-hidden="true">*</span>
                    </label>
                    <input
                      id="step-title-input"
                      className={styles.input}
                      type="text"
                      placeholder={`Step ${order}: Introduction`}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      maxLength={MAX_STEP_TITLE_LENGTH}
                      autoFocus
                    />
                  </div>
                </section>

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
                        {submissionTypeId === null && <option value="">Choose…</option>}
                        {submissionTypes.map((st) => (
                          <option key={st.id} value={st.id}>
                            {submissionTypeLabel(st.type)}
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
                        {gradingTypeId === null && <option value="">Choose…</option>}
                        {gradingTypes.map((gt) => (
                          <option key={gt.id} value={gt.id}>
                            {gradingTypeLabel(gt.type)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {isFileUpload && (
                    <div className={styles.fieldGroup}>
                      <label className={styles.label} htmlFor="step-max-upload-input">
                        Max upload size<span className={styles.requiredStar} aria-hidden="true">*</span>
                      </label>
                      <div className={styles.inlineField}>
                        <input
                          id="step-max-upload-input"
                          className={`${styles.input} ${styles.inputShort}`}
                          type="number"
                          min="1"
                          max={platformMaxUploadMb ?? undefined}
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
                            className={styles.visuallyHidden}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (file) setAutogradeFile(file);
                            }}
                          />
                          <button
                            type="button"
                            className={styles.fileSelectBtn}
                            onClick={() => fileInputRef.current?.click()}
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                              <polyline points="17 8 12 3 7 8" />
                              <line x1="12" y1="3" x2="12" y2="15" />
                            </svg>
                            <span>{autogradeFile || savedGradingFileName ? 'Replace file' : 'Choose file'}</span>
                          </button>
                          {onBrowseTestSuite && savedGradingFileName && !autogradeFile && (
                            <button type="button" className={styles.fileSelectBtn} onClick={onBrowseTestSuite}>
                              Browse files
                            </button>
                          )}
                          <TruncatedText className={styles.fileNameDisplay}>
                            {autogradeFile
                              ? `${autogradeFile.name} (uploads when you save)`
                              : (savedGradingFileName ?? 'No file chosen')}
                          </TruncatedText>
                        </div>
                      </div>

                      <div className={styles.fieldGroup}>
                        <span className={styles.labelRow}>
                          <label className={styles.label} htmlFor="step-grader-config">
                            Grader config
                          </label>
                          {chosenConfig && (
                            <InfoTip label={chosenConfig.label}>
                              <GraderConfigFacts config={chosenConfig} />
                            </InfoTip>
                          )}
                        </span>
                        <GraderConfigSelect
                          id="step-grader-config"
                          value={graderConfigId}
                          options={graderConfigOptions}
                          onChange={setGraderConfigId}
                          selectClassName={styles.select}
                          manageHref="/teacher/grader-configs"
                        />
                        {graderBuild?.usesSetupImages && (
                          <div className={styles.graderImageStatus} role="status">
                            <span>Grader image</span>
                            <ImageBuildStatusPill
                              status={graderBuild.build?.status ?? null}
                              queuePosition={graderBuild.build?.queuePosition}
                            />
                            {graderBuild.build && (graderBuild.graderConfigId ?? defaultConfigId) !== null && (
                              <Link
                                href={`/teacher/grader-configs/${graderBuild.graderConfigId ?? defaultConfigId}/builds/${graderBuild.build.id}`}
                              >
                                {graderBuild.build.status === 'FAILED' ? 'Why it failed' : 'View log'}
                              </Link>
                            )}
                          </div>
                        )}
                      </div>

                      <div className={styles.fieldGroup}>
                        <label className={styles.label} htmlFor="step-build-command">
                          Build command
                        </label>
                        <textarea
                          id="step-build-command"
                          className={styles.textarea}
                          rows={2}
                          maxLength={4000}
                          value={buildCommand}
                          onChange={(e) => setBuildCommand(e.target.value)}
                          placeholder="e.g. npm ci"
                          spellCheck={false}
                        />
                        <span className={styles.hint}>
                          Optional. Runs once with internet inside the unpacked grader to install dependencies or compile.
                        </span>
                      </div>

                      <div className={styles.fieldGroup}>
                        <label className={styles.checkboxLabel}>
                          <input
                            type="checkbox"
                            className={styles.checkbox}
                            checked={singleContainer}
                            onChange={(e) => setSingleContainer(e.target.checked)}
                          />
                          {/* COPY-AUDIT: claude-opus */}
                          <span>Run student code in the grader&apos;s container</span>
                        </label>
                        {/* COPY-AUDIT: claude-opus */}
                        <span className={styles.hint}>
                          For graders that import student code. Graders that use the submission command need this off.
                        </span>
                        {singleContainer && (
                          <div className={styles.graderStateNote} role="note">
                            {/* COPY-AUDIT: claude-opus */}
                            Not tamper-resistant: students can change their own scores. Submissions are graded without
                            the grader check.
                          </div>
                        )}
                      </div>

                      {!singleContainer && graderState && (graderState !== 'READY' || isGraderChanged) && (
                        <div className={styles.graderStateNote} role="note">
                          {/* COPY-AUDIT: claude-opus */}
                          {graderState === 'NOT_CHECKED'
                            ? 'Needs conversion: submissions wait until this grader passes the grader check.'
                            : graderState === 'WAITING'
                              ? 'Submissions on hold: they wait until this grader passes the grader check.'
                              : 'Saving puts new submissions on hold until this grader passes the grader check.'}{' '}
                          <Link href={PLAYGROUND_PATH}>Open the playground</Link>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              </>
            )}

            {activeTab === 'scoring' && (
              <>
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
                            max={100000}
                            value={points}
                            onChange={(val) => setPoints(val ?? 0)}
                            aria-label="Step points"
                          />
                          <span className={styles.unit}>points</span>
                        </div>
                      </div>

                      <div className={styles.fieldGroup}>
                        <label className={styles.label} htmlFor="step-min-score-input">
                          Passing score
                        </label>
                        <div className={styles.inlineField}>
                          <NumberSpinner
                            id="step-min-score-input"
                            min={0}
                            max={100000}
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

                    <div className={styles.scoreBar} aria-hidden="true">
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
                  </div>
                </section>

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
                            max="100000"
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

                    {allowsManyAttempts && (
                      <div className={styles.fieldGroup}>
                        <label className={styles.label} htmlFor="step-grade-policy">
                          Grade to keep
                        </label>
                        <select
                          id="step-grade-policy"
                          className={styles.select}
                          value={gradePolicy}
                          onChange={(e) => setGradePolicy(e.target.value === 'LATEST' ? 'LATEST' : 'HIGHEST')}
                        >
                          <option value="HIGHEST">Highest graded attempt</option>
                          <option value="LATEST">Latest graded attempt</option>
                        </select>
                      </div>
                    )}
                  </div>
                </section>

                {form.hasSubmissions && !isUngraded && <SubmissionTimingSettings form={form} />}

                {form.hasSubmissions && <SimilaritySettings form={form} />}
              </>
            )}

            {activeTab === 'instructions' && (
              <section className={styles.section} aria-labelledby="section-instructions">
                <div>
                  <h3 id="section-instructions" className={styles.sectionTitle}>
                    Instructions<span className={styles.requiredStar} aria-hidden="true">*</span>
                  </h3>
                </div>
                <ContentEditor
                  draft={instructions}
                  onChange={setInstructions}
                  formats={['RICH_TEXT', 'HTML']}
                  idPrefix="step-instructions"
                  label="Instructions"
                  placeholder="Write step instructions..."
                />
              </section>
            )}

            {activeTab === 'grading-notes' && (
              <section className={styles.section} aria-labelledby="section-grading-notes">
                <div>
                  <h3 id="section-grading-notes" className={styles.sectionTitle}>
                    Grading notes
                  </h3>
                  <p className={styles.sectionHint}>Optional. Visible to instructors and TAs only.</p>
                </div>
                <ContentEditor
                  draft={gradingNotes}
                  onChange={setGradingNotes}
                  formats={['RICH_TEXT', 'PLAIN_TEXT', 'HTML']}
                  idPrefix="step-grading-notes"
                  label="Grading notes"
                  placeholder="Notes or rubric reminders for graders..."
                  previewLabel="what graders see"
                  minHeight="140px"
                />
              </section>
            )}

            {activeTab === 'attachments' && (
              <section className={styles.section}>
                <AssignmentResources
                  attachments={attachments}
                  title="Files and links"
                  headingId="step-editor-attachments"
                  compact
                  subtitle={isNew ? 'Adding a file or link saves this step as a draft.' : undefined}
                  manage={manageAttachments}
                />
              </section>
            )}
          </div>

          <div className={styles.modalActions}>
            {isConfirmingClose ? (
              <div className={styles.confirmClose} role="alertdialog" aria-labelledby="confirm-close-text">
                <p id="confirm-close-text" className={styles.confirmText}>
                  You have unsaved changes.
                </p>
                <div className={styles.actionsRight}>
                  <button type="button" className={styles.cancelButton} onClick={cancelClose} autoFocus>
                    Keep editing
                  </button>
                  <button type="button" className={styles.dangerButton} onClick={discardAndClose}>
                    Discard
                  </button>
                  <button
                    type="button"
                    className={styles.draftButton}
                    onClick={() => void saveAndClose()}
                    disabled={isSaving}
                  >
                    {isDraft ? 'Save draft and close' : 'Save and close'}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className={styles.footerStatus} aria-live="polite">
                  {isReady ? (
                    <span className={styles.readyStatus}>
                      <CheckCircleOutlineIcon sx={{ fontSize: 16 }} aria-hidden="true" />
                      {isNew || isDraft ? 'Ready to publish' : 'Ready'}
                    </span>
                  ) : (
                    <span className={styles.missingStatus}>
                      {isDraft ? 'To publish, add: ' : 'Still needed: '}
                      {missing.map((m, i) => (
                        <span key={m.label}>
                          {i > 0 && ', '}
                          <button type="button" className={styles.missingLink} onClick={() => setActiveTab(m.tab)}>
                            {m.label.toLowerCase()}
                          </button>
                        </span>
                      ))}
                    </span>
                  )}
                  <span className={styles.saveStatus}>{saveStatus}</span>
                </div>
                <div className={styles.actionsRight}>
                  {onDelete && !isNew && (
                    <button
                      type="button"
                      className={styles.deleteButton}
                      onClick={onDelete}
                      disabled={isSaving}
                    >
                      Delete
                    </button>
                  )}
                  <button type="button" className={styles.cancelButton} onClick={requestClose} disabled={isSaving}>
                    Close
                  </button>
                  <button
                    type="button"
                    className={styles.draftButton}
                    onClick={() => void saveDraft()}
                    // A published step can always go back to being a draft
                    disabled={isSaving || (isDraft && !isNew && !isDirty)}
                    title={isDraft ? undefined : 'Hide this step from students until you publish it again'}
                  >
                    {savingAs === 'draft' ? 'Saving…' : isDraft ? 'Save draft' : 'Move to drafts'}
                  </button>
                  <button
                    type="submit"
                    className={`${styles.createButton} ${isReady ? styles.createButtonReady : ''}`}
                    disabled={isSaving || !isReady}
                    title={isReady ? undefined : `Add ${missing.map((m) => m.label.toLowerCase()).join(', ')} first`}
                  >
                    {savingAs === 'publish' ? (isNew || isDraft ? 'Publishing…' : 'Saving…') : publishLabel}
                  </button>
                </div>
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
