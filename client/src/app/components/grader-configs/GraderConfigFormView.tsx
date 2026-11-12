'use client';

import Link from 'next/link';
import {
  NETWORK_LABELS,
  NETWORK_OPTIONS,
  draftProblems,
  type GraderConfigDraft,
  type GraderConfigResponseDto,
  type GraderConfigUsageStepDto,
  type GraderLimitsDto,
} from './types';
import { ImageBuildStatusPill } from '@/app/components/grading-runs/ImageBuildStatusPill';
import type { GraderConfigBuildsDto, GraderImageBuildSummaryDto } from './types';
import styles from './grader-configs.module.css';

export interface GraderConfigFormViewProps {
  mode: 'create' | 'edit';
  backHref: string;
  loading: boolean;
  loadError: string | null;
  /** The saved config, when editing. */
  config: GraderConfigResponseDto | null;
  draft: GraderConfigDraft | null;
  onChange: (patch: Partial<GraderConfigDraft>) => void;
  onSave: () => void;
  saving: boolean;
  saveErrors: string[];
  saved: boolean;
  limits: GraderLimitsDto | null;
  /** Steps using this config, in the user's courses. */
  usage: GraderConfigUsageStepDto[] | null;
  usageHref: (step: GraderConfigUsageStepDto) => string;
  onDuplicate?: () => void;
  isDuplicating?: boolean;
  /** Download the saved config as a JSON file (edit mode). */
  onExport?: () => void;
  exporting?: boolean;
  exportError?: string | null;
  /** Setup and grader image builds, when editing a config with a setup or build command. */
  builds?: GraderConfigBuildsDto | null;
  buildHref?: (build: GraderImageBuildSummaryDto) => string;
  onRebuild?: () => void;
  rebuilding?: boolean;
  rebuildMessage?: string | null;
}

function TextField({
  label,
  hint,
  value,
  onChange,
  disabled,
  mono = true,
  wide = false,
  placeholder,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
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
        disabled={disabled}
        spellCheck={false}
      />
      {hint && <span className={styles.hint}>{hint}</span>}
    </label>
  );
}

/** How the workspace looks to the grader with these settings. */
function ContractPreview({ draft }: { draft: GraderConfigDraft }) {
  const path = (value: string) => value.trim().replace(/^\.?\/+/, '') || '.';
  const entries: { name: string; notes: string[] }[] = [
    {
      name: `${path(draft.graderDir)}/`,
      notes: [`your grader zip${draft.unwrapSingleFolder ? '' : ' (as zipped)'}`],
    },
    {
      name: `${path(draft.studentDir)}/`,
      notes: ["the student's files", `(text steps: ${draft.textAnswerFileName || 'answer.txt'})`],
    },
    { name: path(draft.inputFilePath), notes: ['the app writes: points,', 'studentWorkPath, paths'] },
    { name: path(draft.outputFilePath), notes: ['you write: score, feedbackHtml'] },
    ...(draft.reportFilePath.trim()
      ? [{ name: path(draft.reportFilePath), notes: ['optional log, shown on runs'] }]
      : []),
  ];
  const lines = [
    '/workspace',
    ...entries.flatMap((entry, i) => {
      const last = i === entries.length - 1;
      return [`${last ? '└' : '├'} ${entry.name}`, ...entry.notes.map((note) => `${last ? ' ' : '│'}   ${note}`)];
    }),
    '',
    `$ ${draft.command || '(no command)'}`,
    `  from /workspace/${path(draft.workingDir) === '.' ? '' : path(draft.workingDir)}`,
    `  ${draft.timeoutSeconds || '?'}s · ${draft.memoryMb || '?'} MB`,
    `  ${draft.networkAccess === 'NONE' ? 'no network' : 'full internet access'}`,
  ];
  return <pre className={styles.tree}>{lines.join('\n')}</pre>;
}

function BuildRow({
  label,
  build,
  buildHref,
  note = null,
}: {
  label: string;
  build: GraderImageBuildSummaryDto | null;
  buildHref?: (build: GraderImageBuildSummaryDto) => string;
  note?: string | null;
}) {
  return (
    <li className={styles.buildRow}>
      <span className={styles.buildLabel}>{label}</span>
      <span className={styles.buildStatus}>
        <ImageBuildStatusPill status={build?.status ?? null} />
        {build && buildHref && (
          <Link href={buildHref(build)} className={styles.usageLink}>
            {build.status === 'FAILED' ? 'Why it failed' : 'Log'}
          </Link>
        )}
      </span>
      {note && <span className={styles.hint}>{note}</span>}
      {build?.status === 'FAILED' && build.error && <span className={styles.buildError}>{build.error}</span>}
    </li>
  );
}

export function GraderConfigFormView({
  mode,
  backHref,
  loading,
  loadError,
  config,
  draft,
  onChange,
  onSave,
  saving,
  saveErrors,
  saved,
  limits,
  usage,
  usageHref,
  onDuplicate,
  isDuplicating = false,
  onExport,
  exporting = false,
  exportError = null,
  builds = null,
  buildHref,
  onRebuild,
  rebuilding = false,
  rebuildMessage = null,
}: GraderConfigFormViewProps) {
  const back = (
    <Link href={backHref} className={styles.backLink}>
      <span aria-hidden="true">←</span> All grader configs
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

  const readOnly = mode === 'edit' && config !== null && !config.canEdit;
  const isDefault = config?.isSystemDefault ?? false;
  const problems = draftProblems(draft, limits);
  const usageCount = usage?.length ?? config?.usageCount ?? 0;
  const set = <K extends keyof GraderConfigDraft>(key: K) => (value: GraderConfigDraft[K]) =>
    onChange({ [key]: value } as Pick<GraderConfigDraft, K>);

  return (
    <div className={styles.container}>
      {back}

      <div className={styles.titleWrapper}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>
            {mode === 'create' ? 'New grader config' : draft.name || 'Grader config'}
          </h1>
          <div className={styles.titleLine} aria-hidden="true" />
        </div>
        {mode === 'create' && (
          <p className={styles.subtitle}>Starts from the app default. Change only what your grader needs.</p>
        )}
      </div>

      {readOnly && (
        <div className={styles.callout}>
          <span className={styles.calloutTitle}>Only platform admins can change the app default.</span>
          Duplicate it to make your own version you can edit.
          {onDuplicate && (
            <div className={styles.formActions}>
              <button type="button" className={styles.button} onClick={onDuplicate} disabled={isDuplicating}>
                {isDuplicating ? 'Copying...' : 'Duplicate this config'}
              </button>
            </div>
          )}
        </div>
      )}

      {isDefault && !readOnly && (
        <div className={`${styles.callout} ${styles.calloutWarning}`} role="note">
          <span className={styles.calloutTitle}>You are editing the app default.</span>
          Every autograded step that doesn&apos;t choose its own config uses it, across all courses.
          Changing its paths, command or limits can break professors&apos; graders the next time a
          submission is graded. Prefer making a new config for new needs.
        </div>
      )}

      {!isDefault && mode === 'edit' && usageCount > 1 && !readOnly && (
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
        <div>
          <section className={styles.panel} aria-labelledby="basics-title">
            <h2 id="basics-title" className={styles.sectionTitle}>
              Name
            </h2>
            <div className={styles.fieldGrid}>
              <TextField label="Name" value={draft.name} onChange={set('name')} disabled={readOnly} mono={false} wide />
              <label className={`${styles.field} ${styles.fieldWide}`}>
                <span className={styles.label}>Description (optional)</span>
                <textarea
                  className={styles.textarea}
                  value={draft.description}
                  onChange={(e) => onChange({ description: e.target.value })}
                  disabled={readOnly}
                />
              </label>
              <label className={`${styles.field} ${styles.fieldWide}`}>
                <span className={styles.label}>Notes (optional)</span>
                <textarea
                  className={`${styles.textarea} ${styles.notesTextarea}`}
                  value={draft.notes}
                  onChange={(e) => onChange({ notes: e.target.value })}
                  disabled={readOnly}
                  placeholder={'e.g. Step build command: npm ci && npm run build\nUpload grader.zip with tests/ at the top level'}
                />
                <span className={styles.hint}>
                  For you: what steps using this config need, like their build command. Not used
                  for grading, and kept when you export the config.
                </span>
              </label>
            </div>
          </section>

          <section className={styles.panel} aria-labelledby="env-title">
            <h2 id="env-title" className={styles.sectionTitle}>
              Environment
            </h2>
            <div className={styles.fieldGrid}>
              <label className={styles.field}>
                <span className={styles.label}>Image</span>
                <select
                  className={styles.select}
                  value={draft.image}
                  onChange={(e) => onChange({ image: e.target.value })}
                  disabled={readOnly}
                >
                  {(limits?.approvedImages ?? [draft.image]).map((image) => (
                    <option key={image} value={image}>
                      {image}
                    </option>
                  ))}
                </select>
                <span className={styles.hint}>More images can be added to the approved list later.</span>
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Time limit (seconds)</span>
                <input
                  className={styles.input}
                  type="number"
                  min={1}
                  max={limits?.maxGraderTimeoutSeconds}
                  value={draft.timeoutSeconds}
                  onChange={(e) => onChange({ timeoutSeconds: e.target.value })}
                  disabled={readOnly}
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
                  disabled={readOnly}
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
                        disabled={readOnly}
                      />
                      {NETWORK_LABELS[option]}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
            {draft.networkAccess === 'FULL' && (
              <div className={`${styles.callout} ${styles.calloutWarning} ${styles.calloutInPanel}`} role="alert">
                <span className={styles.calloutTitle}>The student&apos;s code gets internet access too.</span>
                Student code runs in the same container as your grader, so with full access it can
                download tools, send data out, or reach other machines. Only turn this on if your
                grader really needs the internet while it runs.
              </div>
            )}
          </section>

          <section className={styles.panel} aria-labelledby="setup-title">
            <h2 id="setup-title" className={styles.sectionTitle}>
              Setup
            </h2>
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
                  disabled={readOnly}
                  placeholder="e.g. apt-get update && apt-get install -y python3-pip"
                  spellCheck={false}
                />
                <span className={styles.hint}>
                  Runs as root when the image is built. Install runtimes and tools here.
                </span>
              </label>
            </div>
            {draft.setupCommand.trim() && (
              <div className={`${styles.callout} ${styles.calloutInPanel}`} role="note">
                Grading runs still use the network setting above. Saving builds the image in the
                background; submissions wait for it the first time.
              </div>
            )}
          </section>

          <section className={styles.panel} aria-labelledby="files-title">
            <h2 id="files-title" className={styles.sectionTitle}>
              Files in and out
            </h2>
            <p className={`${styles.hint} ${styles.panelIntro}`}>
              All paths are relative to <code>/workspace</code> in the container. The files your
              grader reads and writes can&apos;t be inside the student folder.
            </p>
            <div className={styles.fieldGrid}>
              <TextField label="Grader folder" hint="Where your grader zip is unpacked." value={draft.graderDir} onChange={set('graderDir')} disabled={readOnly} />
              <TextField label="Student folder" hint="Where the student's work is placed." value={draft.studentDir} onChange={set('studentDir')} disabled={readOnly} />
              <TextField label="Input file" hint="JSON the app writes for your grader." value={draft.inputFilePath} onChange={set('inputFilePath')} disabled={readOnly} />
              <TextField label="Output file" hint='JSON your grader writes: {"score", "feedbackHtml"}.' value={draft.outputFilePath} onChange={set('outputFilePath')} disabled={readOnly} />
              <TextField label="Report file (optional)" hint="A longer log your grader writes; saved on each run for you." value={draft.reportFilePath} onChange={set('reportFilePath')} disabled={readOnly} placeholder="e.g. out/report.txt" />
              <TextField label="Text answer file" hint="File name for a text step's answer, in the student folder." value={draft.textAnswerFileName} onChange={set('textAnswerFileName')} disabled={readOnly} />
            </div>
          </section>

          <section className={styles.panel} aria-labelledby="run-title">
            <h2 id="run-title" className={styles.sectionTitle}>
              Starting the grader
            </h2>
            <div className={styles.fieldGrid}>
              <TextField label="Command" hint="Run with bash -c." value={draft.command} onChange={set('command')} disabled={readOnly} wide />
              <TextField label="Working directory" hint='"." means /workspace.' value={draft.workingDir} onChange={set('workingDir')} disabled={readOnly} />
              <label className={`${styles.checkboxOption} ${styles.fieldWide}`}>
                <input
                  type="checkbox"
                  checked={draft.unwrapSingleFolder}
                  onChange={(e) => onChange({ unwrapSingleFolder: e.target.checked })}
                  disabled={readOnly}
                />
                If a zip holds a single folder, unpack it from inside that folder
              </label>
              <div className={`${styles.field} ${styles.fieldWide}`}>
                <label className={styles.checkboxOption}>
                  <input
                    type="checkbox"
                    checked={draft.recordActivity}
                    onChange={(e) => onChange({ recordActivity: e.target.checked })}
                    disabled={readOnly}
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
                      disabled={readOnly || !draft.recordActivity}
                    />
                    Also record every file opened
                  </label>
                  <span className={`${styles.hint} ${styles.checkboxHint}`}>
                    Much slower for graders that load many files.
                  </span>
                </div>
              </div>
            </div>
          </section>
        </div>

        <aside className={styles.contract} aria-labelledby="contract-title">
          {!readOnly && (
            <section className={styles.panel} aria-label="Save">
              <div className={styles.formActions}>
                <button
                  type="button"
                  className={`${styles.button} ${styles.buttonPrimary}`}
                  onClick={onSave}
                  disabled={saving || problems.length > 0}
                >
                  {saving ? 'Saving...' : mode === 'create' ? 'Create config' : 'Save changes'}
                </button>
                {saved && (
                  <span className={styles.savedNotice} role="status">
                    Saved
                  </span>
                )}
                {problems.length > 0 && <span className={styles.hint}>{problems[0]}</span>}
              </div>
            </section>
          )}

          {mode === 'edit' && onExport && (
            <section className={styles.panel} aria-labelledby="export-title">
              <h2 id="export-title" className={styles.sectionTitle}>
                JSON file
              </h2>
              <p className={styles.hint}>
                Download the saved config, notes included, to keep with your grader&apos;s source.
                Import it from the Grader configs page.
              </p>
              <div className={styles.formActions}>
                <button type="button" className={styles.button} onClick={onExport} disabled={exporting}>
                  {exporting ? 'Exporting...' : 'Export JSON'}
                </button>
              </div>
              {exportError && (
                <p className={styles.hint} role="alert">
                  {exportError}
                </p>
              )}
            </section>
          )}

          <section className={styles.panel}>
            <h2 id="contract-title" className={styles.sectionTitle}>
              What your grader receives
            </h2>
            <ContractPreview draft={draft} />
          </section>

          {mode === 'edit' && builds?.usesSetupImages && (
            <section className={styles.panel} aria-labelledby="image-title">
              <h2 id="image-title" className={styles.sectionTitle}>
                Image
              </h2>
              <ul className={styles.buildList}>
                {builds.setupImage !== null || draft.setupCommand.trim() ? (
                  <BuildRow label="Setup image" build={builds.setupImage} buildHref={buildHref} />
                ) : null}
                {builds.steps.map((step) => (
                  <BuildRow
                    key={step.stepId}
                    label={`${step.assignmentTitle} › Step ${step.stepOrder}`}
                    build={step.build}
                    buildHref={buildHref}
                    note={step.hasGradingFile ? null : 'No grader zip uploaded yet'}
                  />
                ))}
              </ul>
              {!readOnly && onRebuild && (
                <div className={styles.formActions}>
                  <button type="button" className={styles.button} onClick={onRebuild} disabled={rebuilding}>
                    {rebuilding ? 'Starting...' : 'Rebuild from scratch'}
                  </button>
                </div>
              )}
              {rebuildMessage && (
                <p className={styles.hint} role="status">
                  {rebuildMessage}
                </p>
              )}
            </section>
          )}

          {mode === 'edit' && usage && (
            <section className={styles.panel} aria-labelledby="usage-title">
              <h2 id="usage-title" className={styles.sectionTitle}>
                Used by
              </h2>
              {usage.length === 0 ? (
                <p className={styles.notice}>None of your autograded steps use this config.</p>
              ) : (
                <ul className={styles.usageList}>
                  {usage.map((step) => (
                    <li key={step.stepId}>
                      <Link href={usageHref(step)} className={styles.usageLink}>
                        {step.courseTitle} › {step.assignmentTitle} › Step {step.stepOrder}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
