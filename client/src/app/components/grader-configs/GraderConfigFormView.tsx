'use client';

import Link from 'next/link';
import { useRef, type KeyboardEvent } from 'react';
import {
  GRADER_CONFIG_TABS,
  NETWORK_LABELS,
  NETWORK_OPTIONS,
  draftProblems,
  type GraderConfigDraft,
  type GraderConfigResponseDto,
  type GraderConfigTab,
  type GraderLimitsDto,
} from './types';
import { ContractPreview, FullNetworkWarning } from './GraderConfigParts';
import { GraderImagePicker } from './GraderImagePicker';
import styles from './grader-configs.module.css';

export interface GraderConfigFormViewProps {
  mode: 'create' | 'edit';
  /** Where Cancel and the back link go: the config's page, or the list for a new one. */
  backHref: string;
  backLabel: string;
  loading: boolean;
  loadError: string | null;
  /** The saved config, when editing. */
  config: GraderConfigResponseDto | null;
  draft: GraderConfigDraft | null;
  onChange: (patch: Partial<GraderConfigDraft>) => void;
  activeTab: GraderConfigTab;
  onTabChange: (tab: GraderConfigTab) => void;
  onSave: () => void;
  /** Leaves the form (asks first when there are unsaved changes). */
  onCancel: () => void;
  saving: boolean;
  saveErrors: string[];
  isDirty: boolean;
  limits: GraderLimitsDto | null;
  /** Steps using this config, when editing. */
  usageCount: number;
}

function TextField({
  label,
  hint,
  value,
  onChange,
  mono = true,
  wide = false,
  placeholder,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  mono?: boolean;
  wide?: boolean;
  placeholder?: string;
}) {
  return (
    <label className={`${styles.field} ${wide ? styles.fieldWide : ''}`}>
      <span className={styles.label}>{label}</span>
      <input
        className={`${styles.input} ${mono ? styles.mono : ''}`}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
      />
      {hint && <span className={styles.hint}>{hint}</span>}
    </label>
  );
}

/**
 * Creating or editing a grader config, split into tabs that can be visited in any order. The
 * save button works from any tab once nothing is missing.
 */
export function GraderConfigFormView({
  mode,
  backHref,
  backLabel,
  loading,
  loadError,
  config,
  draft,
  onChange,
  activeTab,
  onTabChange,
  onSave,
  onCancel,
  saving,
  saveErrors,
  isDirty,
  limits,
  usageCount,
}: GraderConfigFormViewProps) {
  const tabRefs = useRef<Partial<Record<GraderConfigTab, HTMLButtonElement | null>>>({});
  const back = (
    <Link
      href={backHref}
      className={styles.backLink}
      onClick={(e) => {
        // Goes through Cancel so unsaved changes are asked about first
        if (draft) {
          e.preventDefault();
          onCancel();
        }
      }}
    >
      <span aria-hidden="true">←</span> {backLabel}
    </Link>
  );

  if (!draft) {
    return (
      <div className={styles.container}>
        {back}
        {loading ? (
          <div className={styles.emptyState}>Loading grader config...</div>
        ) : (
          <div className={`${styles.callout} ${styles.calloutWarning}`} role="alert">
            {loadError ?? 'This grader config could not be found.'}
          </div>
        )}
      </div>
    );
  }

  if (mode === 'edit' && config && !config.canEdit) {
    return (
      <div className={styles.container}>
        {back}
        <div className={styles.callout} role="alert">
          <span className={styles.calloutTitle}>Only platform admins can change the app default.</span>
          Go back to the config to duplicate it and make your own version.
        </div>
      </div>
    );
  }

  const isDefault = config?.isSystemDefault ?? false;
  const problems = draftProblems(draft, limits);
  const problemsOn = (tab: GraderConfigTab) => problems.filter((p) => p.tab === tab).length;
  const set =
    <K extends keyof GraderConfigDraft>(key: K) =>
    (value: GraderConfigDraft[K]) =>
      onChange({ [key]: value } as Pick<GraderConfigDraft, K>);

  // Arrow keys move between tabs, as in a standard tab list
  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const delta = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!delta) return;
    e.preventDefault();
    const next = GRADER_CONFIG_TABS[(index + delta + GRADER_CONFIG_TABS.length) % GRADER_CONFIG_TABS.length];
    onTabChange(next.id);
    tabRefs.current[next.id]?.focus();
  };

  return (
    <div className={styles.container}>
      {back}

      <div className={styles.titleWrapper}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>
            {mode === 'create' ? 'New grader config' : `Edit ${config?.name || 'grader config'}`}
          </h1>
          <div className={styles.titleLine} aria-hidden="true" />
        </div>
        {mode === 'create' && (
          <p className={styles.subtitle}>Starts from the app default. Change only what your grader needs.</p>
        )}
      </div>

      {isDefault && (
        <div className={`${styles.callout} ${styles.calloutWarning}`} role="note">
          <span className={styles.calloutTitle}>You are editing the app default.</span>
          Every autograded step that doesn&apos;t choose its own config uses it, across all courses.
          Changing its paths, command or limits can break professors&apos; graders the next time a
          submission is graded. Prefer making a new config for new needs.
        </div>
      )}

      {!isDefault && mode === 'edit' && usageCount > 1 && (
        <div className={styles.callout} role="note">
          Used by {usageCount} steps. Changes apply to all of them the next time they are graded.
        </div>
      )}

      {saveErrors.length > 0 && (
        <div className={`${styles.callout} ${styles.calloutWarning}`} role="alert">
          <span className={styles.calloutTitle}>The config wasn&apos;t saved:</span>
          <ul className={styles.errorList}>
            {saveErrors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}

      <div className={styles.formLayout}>
        <div className={`${styles.panel} ${styles.formPanel}`}>
          <div className={styles.tabList} role="tablist" aria-label="Grader config sections">
            {GRADER_CONFIG_TABS.map((tab, index) => {
              const count = problemsOn(tab.id);
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[tab.id] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`config-tab-${tab.id}`}
                  aria-selected={isActive}
                  aria-controls={`config-panel-${tab.id}`}
                  tabIndex={isActive ? 0 : -1}
                  className={`${styles.tab} ${isActive ? styles.tabActive : ''}`}
                  onClick={() => onTabChange(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, index)}
                >
                  {tab.label}
                  {count > 0 && (
                    <span className={styles.tabProblem} title={`${count} to fix`}>
                      <span className={styles.visuallyHidden}>, {count} to fix</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div
            className={styles.tabPanel}
            role="tabpanel"
            id={`config-panel-${activeTab}`}
            aria-labelledby={`config-tab-${activeTab}`}
          >
            {activeTab === 'basics' && (
              <div className={styles.fieldGrid}>
                <TextField label="Name" value={draft.name} onChange={set('name')} mono={false} wide />
                <label className={`${styles.field} ${styles.fieldWide}`}>
                  <span className={styles.label}>Description (optional)</span>
                  <textarea
                    className={styles.textarea}
                    value={draft.description}
                    onChange={(e) => onChange({ description: e.target.value })}
                  />
                </label>
                <label className={`${styles.field} ${styles.fieldWide}`}>
                  <span className={styles.label}>Notes (optional)</span>
                  <textarea
                    className={`${styles.textarea} ${styles.notesTextarea}`}
                    value={draft.notes}
                    onChange={(e) => onChange({ notes: e.target.value })}
                    placeholder={'e.g. Step build command: npm ci && npm run build\nUpload grader.zip with tests/ at the top level'}
                  />
                  <span className={styles.hint}>
                    For you: what steps using this config need, like their build command. Not used for
                    grading, and kept when you export the config.
                  </span>
                </label>
              </div>
            )}

            {activeTab === 'environment' && (
              <>
                <div className={styles.fieldGrid}>
                  <GraderImagePicker
                    images={limits?.images ?? null}
                    value={draft.image}
                    onChange={(image) => onChange({ image })}
                    disabled={false}
                  />
                  <label className={styles.field}>
                    <span className={styles.label}>Time limit (seconds)</span>
                    <input
                      className={styles.input}
                      type="number"
                      min={1}
                      max={limits?.maxGraderTimeoutSeconds}
                      value={draft.timeoutSeconds}
                      onChange={(e) => onChange({ timeoutSeconds: e.target.value })}
                    />
                    {limits && <span className={styles.hint}>Up to {limits.maxGraderTimeoutSeconds} seconds.</span>}
                  </label>
                  <label className={styles.field}>
                    <span className={styles.label}>Memory limit (MB)</span>
                    <input
                      className={styles.input}
                      type="number"
                      min={64}
                      max={limits?.maxGraderMemoryMb}
                      value={draft.memoryMb}
                      onChange={(e) => onChange({ memoryMb: e.target.value })}
                    />
                    {limits && <span className={styles.hint}>Up to {limits.maxGraderMemoryMb} MB.</span>}
                  </label>
                  <fieldset className={`${styles.field} ${styles.fieldWide} ${styles.fieldset}`}>
                    <legend className={styles.label}>Network access</legend>
                    <div className={styles.radioGroup}>
                      {NETWORK_OPTIONS.map((option) => (
                        <label key={option} className={styles.radioOption}>
                          <input
                            type="radio"
                            name="networkAccess"
                            value={option}
                            checked={draft.networkAccess === option}
                            onChange={() => onChange({ networkAccess: option })}
                          />
                          {NETWORK_LABELS[option]}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                </div>
                {draft.networkAccess === 'FULL' && <FullNetworkWarning inPanel />}
              </>
            )}

            {activeTab === 'setup' && (
              <>
                <p className={`${styles.hint} ${styles.panelIntro}`}>
                  The setup command runs once and is saved into the grader&apos;s image, not on every
                  submission. It has internet access while it runs and stops at the first line that
                  fails. Each step can add its own build command for its grader zip.
                </p>
                <div className={styles.fieldGrid}>
                  <label className={`${styles.field} ${styles.fieldWide}`}>
                    <span className={styles.label}>Setup command (optional)</span>
                    <textarea
                      className={`${styles.textarea} ${styles.mono}`}
                      value={draft.setupCommand}
                      onChange={(e) => onChange({ setupCommand: e.target.value })}
                      placeholder="e.g. apt-get update && apt-get install -y python3-pip"
                      spellCheck={false}
                    />
                    <span className={styles.hint}>Runs as root when the image is built. Install runtimes and tools here.</span>
                  </label>
                </div>
                {draft.setupCommand.trim() && (
                  <div className={`${styles.callout} ${styles.calloutInPanel}`} role="note">
                    Grading runs still use the network setting on the Environment tab. Saving builds the
                    image in the background; submissions wait for it the first time.
                  </div>
                )}
              </>
            )}

            {activeTab === 'files' && (
              <>
                <p className={`${styles.hint} ${styles.panelIntro}`}>
                  All paths are relative to <code>/workspace</code> in the container. The files your
                  grader reads and writes can&apos;t be inside the student folder.
                </p>
                <div className={styles.fieldGrid}>
                  <TextField label="Grader folder" hint="Where your grader zip is unpacked." value={draft.graderDir} onChange={set('graderDir')} />
                  <TextField label="Student folder" hint="Where the student's work is placed." value={draft.studentDir} onChange={set('studentDir')} />
                  <TextField label="Input file" hint="JSON the app writes for your grader." value={draft.inputFilePath} onChange={set('inputFilePath')} />
                  <TextField label="Output file" hint='JSON your grader writes: {"score", "feedbackHtml"}.' value={draft.outputFilePath} onChange={set('outputFilePath')} />
                  <TextField label="Report file (optional)" hint="A longer log your grader writes; saved on each run for you." value={draft.reportFilePath} onChange={set('reportFilePath')} placeholder="e.g. out/report.txt" />
                  <TextField label="Text answer file" hint="File name for a text step's answer, in the student folder." value={draft.textAnswerFileName} onChange={set('textAnswerFileName')} />
                </div>
              </>
            )}

            {activeTab === 'run' && (
              <div className={styles.fieldGrid}>
                <TextField label="Command" hint="Run with bash -c." value={draft.command} onChange={set('command')} wide />
                <TextField label="Working directory" hint='"." means /workspace.' value={draft.workingDir} onChange={set('workingDir')} />
                <label className={`${styles.checkboxOption} ${styles.fieldWide}`}>
                  <input
                    type="checkbox"
                    checked={draft.unwrapSingleFolder}
                    onChange={(e) => onChange({ unwrapSingleFolder: e.target.checked })}
                  />
                  If a zip holds a single folder, unpack it from inside that folder
                </label>
                <div className={`${styles.field} ${styles.fieldWide}`}>
                  <label className={styles.checkboxOption}>
                    <input
                      type="checkbox"
                      checked={draft.recordActivity}
                      onChange={(e) => onChange({ recordActivity: e.target.checked })}
                    />
                    Record activity log
                  </label>
                  <span className={`${styles.hint} ${styles.checkboxHint}`}>
                    Records which programs the grader runs, network attempts, and files created,
                    changed or deleted, for every run of steps using this config. Students aren&apos;t
                    told.
                  </span>
                  <div className={`${styles.field} ${styles.checkboxNested}`}>
                    <label className={styles.checkboxOption}>
                      <input
                        type="checkbox"
                        checked={draft.recordActivity && draft.recordFileOpens}
                        onChange={(e) => onChange({ recordFileOpens: e.target.checked })}
                        disabled={!draft.recordActivity}
                      />
                      Also record every file opened
                    </label>
                    <span className={`${styles.hint} ${styles.checkboxHint}`}>Much slower for graders that load many files.</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        <aside className={styles.contract} aria-labelledby="contract-title">
          <section className={styles.panel} aria-label="Save">
            {problems.length > 0 ? (
              <ul className={styles.problemList}>
                {problems.map((p) => (
                  <li key={p.message}>
                    <button type="button" className={styles.problemLink} onClick={() => onTabChange(p.tab)}>
                      {p.message}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.readyNote}>{isDirty || mode === 'create' ? 'Ready to save' : 'No changes'}</p>
            )}
            <div className={styles.formActions}>
              <button
                type="button"
                className={`${styles.button} ${styles.buttonPrimary}`}
                onClick={onSave}
                disabled={saving || problems.length > 0 || (mode === 'edit' && !isDirty)}
              >
                {saving ? 'Saving...' : mode === 'create' ? 'Create config' : 'Save changes'}
              </button>
              <button type="button" className={styles.button} onClick={onCancel} disabled={saving}>
                Cancel
              </button>
            </div>
          </section>

          <section className={styles.panel}>
            <h2 id="contract-title" className={styles.sectionTitle}>
              What your grader receives
            </h2>
            <ContractPreview draft={draft} />
          </section>
        </aside>
      </div>
    </div>
  );
}
