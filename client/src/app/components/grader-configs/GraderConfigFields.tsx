'use client';

import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import {
  GRADER_CONFIG_TABS,
  NETWORK_LABELS,
  NETWORK_OPTIONS,
  type GraderConfigDraft,
  type GraderConfigProblem,
  type GraderConfigTab,
  type GraderLimitsDto,
} from './types';
import { FullNetworkWarning } from './GraderConfigParts';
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
            fails.{' '}
            {context === 'lab'
              ? 'The build command below runs after it, with your grader zip in place.'
              : 'Each step can add its own build command for its grader zip.'}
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
                  Each run gets its own Docker daemon, so the grader can use <code>docker</code> and{' '}
                  <code>docker compose</code> (for example to start a database). Docker is installed in the
                  setup image. Runs take a few seconds longer to start, and the activity log can&apos;t be
                  recorded.
                  {limits && !limits.dockerEnabled && (
                    <> This server no longer offers Docker in runs, so turn this off before saving.</>
                  )}
                </span>
              </div>
              {draft.allowDocker && (
                <label className={`${styles.field} ${styles.fieldWide}`}>
                  <span className={styles.label}>Docker images (optional)</span>
                  <textarea
                    className={`${styles.textarea} ${styles.mono}`}
                    value={draft.dockerImages}
                    onChange={(e) => onChange({ dockerImages: e.target.value })}
                    placeholder="e.g. postgres:17"
                    spellCheck={false}
                  />
                  <span className={styles.hint}>
                    One per line, at most 5, by tag (e.g. <code>postgres:17</code>, not a digest). Loaded into each
                    run&apos;s Docker before the grader starts, since runs can&apos;t pull images without network
                    access.
                  </span>
                </label>
              )}
            </div>
          )}
          {(draft.setupCommand.trim() || draft.allowDocker) && (
            <div className={`${styles.callout} ${styles.calloutInPanel}`} role="note">
              Grading runs still use the network setting on the Environment tab.{' '}
              {context === 'lab'
                ? 'The image is built the first time you run; later runs reuse it until the setup or build command changes.'
                : 'Saving builds the image in the background; submissions wait for it the first time.'}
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
              Records which programs the grader runs, network attempts, and files created,
              changed or deleted,{' '}
              {context === 'lab'
                ? 'for every run in this lab.'
                : "for every run of steps using this config. Students aren't told."}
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
