'use client';

import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import {
  GRADER_CONFIG_TABS,
  NETWORK_LABELS,
  NETWORK_OPTIONS,
  isolationProblems,
  type GraderConfigDraft,
  type GraderConfigProblem,
  type GraderConfigTab,
  type GraderLimitsDto,
} from './types';
import { FullNetworkWarning, SharedFilesWarning } from './GraderConfigParts';
import { GraderImagePicker } from './GraderImagePicker';
import { ScrollableTabList } from '@/app/components/scrollable-tabs';
import styles from './grader-configs.module.css';

export interface GraderConfigFieldsProps {
  draft: GraderConfigDraft;
  onChange: (patch: Partial<GraderConfigDraft>) => void;
  activeTab: GraderConfigTab;
  onTabChange: (tab: GraderConfigTab) => void;
  limits: GraderLimitsDto | null;
  /** Problems to flag on their tabs. */
  problems: GraderConfigProblem[];
  /** The tabs to show, in order. All of them by default. */
  tabs?: { id: GraderConfigTab; label: string }[];
  /** A saved config, or a playground lab (which words a few hints differently). */
  context?: 'config' | 'lab';
  /** Shown under the setup command, e.g. a lab's build command. */
  setupExtra?: ReactNode;
}

export function TextField({
  label,
  hint,
  value,
  onChange,
  mono = true,
  wide = false,
  placeholder,
  maxLength,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  mono?: boolean;
  wide?: boolean;
  placeholder?: string;
  maxLength?: number;
}) {
  return (
    <label className={`${styles.field} ${wide ? styles.fieldWide : ''}`}>
      <span className={styles.label}>{label}</span>
      <input
        className={`${styles.input} ${mono ? styles.mono : ''}`}
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
      />
      {hint && <span className={styles.hint}>{hint}</span>}
    </label>
  );
}

/** A grader config's settings as tabs, shared by the config form and the playground. */
export function GraderConfigFields({
  draft,
  onChange,
  activeTab,
  onTabChange,
  limits,
  problems,
  tabs = GRADER_CONFIG_TABS,
  context = 'config',
  setupExtra,
}: GraderConfigFieldsProps) {
  const tabRefs = useRef<Partial<Record<GraderConfigTab, HTMLButtonElement | null>>>({});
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
    const next = tabs[(index + delta + tabs.length) % tabs.length];
    onTabChange(next.id);
    tabRefs.current[next.id]?.focus();
  };

  return (
    <>
    <ScrollableTabList className={styles.tabList} aria-label="Grader config sections">
      {tabs.map((tab, index) => {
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
    </ScrollableTabList>

    <div
      className={styles.tabPanel}
      role="tabpanel"
      id={`config-panel-${activeTab}`}
      aria-labelledby={`config-tab-${activeTab}`}
    >
      {activeTab === 'basics' && (
        <div className={styles.fieldGrid}>
          <TextField label="Name" value={draft.name} onChange={set('name')} mono={false} wide maxLength={80} />
          <label className={`${styles.field} ${styles.fieldWide}`}>
            <span className={styles.label}>Description (optional)</span>
            <textarea
              className={styles.textarea}
              value={draft.description}
              maxLength={500}
              onChange={(e) => onChange({ description: e.target.value })}
            />
          </label>
          <label className={`${styles.field} ${styles.fieldWide}`}>
            <span className={styles.label}>Notes (optional)</span>
            <textarea
              className={`${styles.textarea} ${styles.notesTextarea}`}
              value={draft.notes}
              maxLength={10000}
              onChange={(e) => onChange({ notes: e.target.value })}
              placeholder={'e.g. Step build command: npm ci && npm run build\nUpload grader.zip with tests/ at the top level'}
            />
            <span className={styles.hint}>
              Internal notes saved with the config (included in exports, not used during grading).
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
          {draft.networkAccess === 'FULL' && <FullNetworkWarning always={draft.studentUsesNetwork} inPanel />}
        </>
      )}

      {activeTab === 'student' && (
        <>
          {/* COPY-AUDIT: claude-opus */}
          <p className={`${styles.hint} ${styles.panelIntro}`}>
            Used in isolated runs, where student code has its own container.
          </p>
          <div className={styles.fieldGrid}>
            <label className={styles.field}>
              {/* COPY-AUDIT: claude-opus */}
              <span className={styles.label}>Student memory limit (MB)</span>
              <input
                className={styles.input}
                type="number"
                min={64}
                max={limits?.maxGraderMemoryMb}
                value={draft.studentMemoryMb}
                onChange={(e) => onChange({ studentMemoryMb: e.target.value })}
              />
              {limits && (
                <span className={styles.hint}>
                  {/* COPY-AUDIT: claude-opus */}
                  With the grader&apos;s memory limit, up to {limits.maxGraderMemoryMb} MB.
                </span>
              )}
            </label>
            <div className={`${styles.field} ${styles.fieldWide}`}>
              <label className={styles.checkboxOption}>
                <input
                  type="checkbox"
                  checked={draft.studentUsesNetwork}
                  onChange={(e) => onChange({ studentUsesNetwork: e.target.checked })}
                />
                {/* COPY-AUDIT: claude-opus */}
                Connect student code to the grader&apos;s network
              </label>
              {/* COPY-AUDIT: claude-opus */}
              <span className={`${styles.hint} ${styles.checkboxHint}`}>
                Needed when the grader sends requests to a student&apos;s server.
              </span>
            </div>
            <div className={`${styles.field} ${styles.fieldWide}`}>
              <label className={styles.checkboxOption}>
                <input
                  type="checkbox"
                  checked={draft.shareSubmission}
                  onChange={(e) => onChange({ shareSubmission: e.target.checked })}
                />
                {/* COPY-AUDIT: claude-opus */}
                Share submitted files with the grader
              </label>
              {/* COPY-AUDIT: claude-opus */}
              <span className={`${styles.hint} ${styles.checkboxHint}`}>
                Gives the grader a read-only copy, for images, PDFs or source checks.
              </span>
            </div>
          </div>
          {draft.shareSubmission && <SharedFilesWarning inPanel />}
          {isolationProblems(draft, limits).map((problem) => (
            <div key={problem} className={`${styles.callout} ${styles.calloutInPanel}`} role="note">
              {problem}
            </div>
          ))}
        </>
      )}

      {activeTab === 'setup' && (
        <>
          <p className={`${styles.hint} ${styles.panelIntro}`}>
            Runs once as root with internet access when building the setup image. Stops on the first
            failing command.
          </p>
          <div className={styles.fieldGrid}>
            <label className={`${styles.field} ${styles.fieldWide}`}>
              <span className={styles.label}>Setup command (optional)</span>
              <textarea
                className={`${styles.textarea} ${styles.mono}`}
                value={draft.setupCommand}
                maxLength={4000}
                onChange={(e) => onChange({ setupCommand: e.target.value })}
                placeholder="e.g. apt-get update && apt-get install -y python3-pip"
                spellCheck={false}
              />
              {/* COPY-AUDIT: claude-opus */}
              <span className={styles.hint}>
                Install runtimes and system packages here. Student code can read everything this
                adds, so keep tests and secrets in the grader zip.
              </span>
            </label>
          </div>
          {setupExtra}
          {/* Only offered where the server has Docker in runs; a config that already has it on
              still shows it, so it can be turned off */}
          {(limits?.dockerEnabled || draft.allowDocker) && (
            <div className={styles.fieldGrid}>
              <div className={`${styles.field} ${styles.fieldWide}`}>
                <label className={styles.checkboxOption}>
                  <input
                    type="checkbox"
                    checked={draft.allowDocker}
                    onChange={(e) =>
                      onChange(
                        e.target.checked
                          ? { allowDocker: true, recordActivity: false, recordFileOpens: false }
                          : { allowDocker: false },
                      )
                    }
                  />
                  Allow Docker in grading runs
                </label>
                <span className={`${styles.hint} ${styles.checkboxHint}`}>
                  Provides an isolated Docker daemon per run (disables activity logging and adds
                  startup time).
                  {limits && !limits.dockerEnabled && (
                    <> Disabled on this server — turn off before saving.</>
                  )}
                </span>
              </div>
              {draft.allowDocker && (
                <label className={`${styles.field} ${styles.fieldWide}`}>
                  <span className={styles.label}>Docker images (optional)</span>
                  <textarea
                    className={`${styles.textarea} ${styles.mono}`}
                    value={draft.dockerImages}
                    maxLength={2000}
                    onChange={(e) => onChange({ dockerImages: e.target.value })}
                    placeholder="e.g. postgres:17"
                    spellCheck={false}
                  />
                  <span className={styles.hint}>
                    Up to 5 image tags (one per line, no digests). Pre-loaded into each run for
                    offline use.
                  </span>
                </label>
              )}
            </div>
          )}
          {(draft.setupCommand.trim() || draft.allowDocker) && (
            <div className={`${styles.callout} ${styles.calloutInPanel}`} role="note">
              Grading runs still follow the Environment network setting.{' '}
              {context === 'lab'
                ? 'The image builds on first run and is reused until setup or build commands change.'
                : 'Image builds run in the background after saving.'}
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
            <TextField label="Grader folder" hint="Where your grader zip is unpacked." value={draft.graderDir} onChange={set('graderDir')} maxLength={200} />
            <TextField label="Student folder" hint="Where the student's work is placed." value={draft.studentDir} onChange={set('studentDir')} maxLength={200} />
            <TextField label="Input file" hint="JSON the app writes for your grader." value={draft.inputFilePath} onChange={set('inputFilePath')} maxLength={200} />
            <TextField label="Output file" hint='JSON your grader writes: {"score", "feedbackHtml"}.' value={draft.outputFilePath} onChange={set('outputFilePath')} maxLength={200} />
            <TextField label="Report file (optional)" hint="Optional report file saved with each run." value={draft.reportFilePath} onChange={set('reportFilePath')} placeholder="e.g. out/report.txt" maxLength={200} />
            <TextField label="Text answer file" hint="File name for a text step's answer, in the student folder." value={draft.textAnswerFileName} onChange={set('textAnswerFileName')} maxLength={100} />
          </div>
        </>
      )}

      {activeTab === 'run' && (
        <div className={styles.fieldGrid}>
          <TextField label="Command" hint="Run with bash -c." value={draft.command} onChange={set('command')} wide maxLength={500} />
          <TextField label="Working directory" hint='"." means /workspace.' value={draft.workingDir} onChange={set('workingDir')} maxLength={200} />
          <label className={`${styles.checkboxOption} ${styles.fieldWide}`}>
            <input
              type="checkbox"
              checked={draft.unwrapSingleFolder}
              onChange={(e) => onChange({ unwrapSingleFolder: e.target.checked })}
            />
            Strip single top-level folder when unpacking zips
          </label>
          <div className={`${styles.field} ${styles.fieldWide}`}>
            <label className={styles.checkboxOption}>
              <input
                type="checkbox"
                checked={draft.recordActivity}
                onChange={(e) => onChange({ recordActivity: e.target.checked })}
                disabled={draft.allowDocker}
              />
              Record activity log
            </label>
            {draft.allowDocker && (
              <span className={`${styles.hint} ${styles.checkboxHint}`}>
                Not available while Docker is allowed (on the Setup tab).
              </span>
            )}
            <span className={`${styles.hint} ${styles.checkboxHint}`}>
              Logs executed processes, network attempts, and file changes for each run (visible to
              instructors only).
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

    </>
  );
}
