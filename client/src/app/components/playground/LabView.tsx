'use client';

import { useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { GraderConfigFields } from '@/app/components/grader-configs/GraderConfigFields';
import { ContractPreview } from '@/app/components/grader-configs/GraderConfigParts';
import type {
  GraderConfigDraft,
  GraderConfigTab,
  GraderLimitsDto,
} from '@/app/components/grader-configs/types';
import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import { LabSamplesPanel } from './LabSamplesPanel';
import {
  LAB_TABS,
  PLAYGROUND_PATH,
  labDraftProblems,
  labNameProblem,
  type LabDraft,
  type LabDto,
} from './types';
import styles from './playground.module.css';

export interface LabViewProps {
  lab: LabDto | null;
  loading: boolean;
  loadError: string | null;
  limits: GraderLimitsDto | null;

  draft: LabDraft | null;
  onConfigChange: (patch: Partial<GraderConfigDraft>) => void;
  onBuildCommandChange: (value: string) => void;
  onPointsChange: (value: string) => void;
  activeTab: GraderConfigTab;
  onTabChange: (tab: GraderConfigTab) => void;
  isDirty: boolean;
  saving: boolean;
  saveErrors: string[];
  onSave: () => void;
  onDiscard: () => void;

  onUploadGrader: (file: File) => void;
  uploadingGrader: boolean;
  graderError: string | null;
  graderUrl: string | null;

  runHref: (runId: number) => string;
  onRun: (sampleIds?: number[]) => void;
  starting: boolean;
  runError: string | null;
  onAddSample: () => void;
  onDeleteSample: (sampleId: number) => void;
  busySampleId: number | null;

  /** Save the settings as a new config. */
  onSaveAsConfig: (name: string) => void;
  /** Save the settings onto the config the lab started from. */
  onUpdateSourceConfig: () => void;
  savingConfig: boolean;
  configMessage: string | null;
  savedConfigHref: string | null;

  addSampleModal: ReactNode;
  /** The live shell panel (LabShellPanel), driven by its own container hook. */
  shellPanel: ReactNode;
}

/**
 * One lab: its settings on the left (the grader config tabs, saved when you run), its grader
 * and samples with their latest results on the right.
 */
export function LabView(props: LabViewProps) {
  const { lab, draft, limits } = props;
  const fileInput = useRef<HTMLInputElement>(null);
  // UI-only: the name typed for "Save as new config"
  const [configName, setConfigName] = useState('');

  const back = (
    <Link href={PLAYGROUND_PATH} className={configStyles.backLink}>
      <span aria-hidden="true">←</span> All labs
    </Link>
  );

  if (!lab || !draft) {
    return (
      <div className={configStyles.container}>
        {back}
        {props.loading ? (
          <div className={configStyles.emptyState}>Loading lab...</div>
        ) : (
          <div className={`${configStyles.callout} ${configStyles.calloutWarning}`} role="alert">
            {props.loadError ?? 'This lab could not be found.'}
          </div>
        )}
      </div>
    );
  }

  const problems = labDraftProblems(draft, limits);
  const nameProblem = labNameProblem(draft);
  const blocked = problems.length > 0 || nameProblem !== null;

  return (
    <div className={configStyles.container}>
      {back}

      <div className={configStyles.titleWrapper}>
        <div className={configStyles.titleRow}>
          <h1 className={configStyles.title}>{lab.name}</h1>
          <div className={configStyles.titleLine} aria-hidden="true" />
        </div>
        <p className={configStyles.subtitle}>
          Change any setting, then run. Unsaved changes are saved before each run.
        </p>
      </div>

      {props.saveErrors.length > 0 && (
        <div className={`${configStyles.callout} ${configStyles.calloutWarning}`} role="alert">
          <span className={configStyles.calloutTitle}>The settings weren&apos;t saved:</span>
          <ul className={configStyles.errorList}>
            {props.saveErrors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      {props.runError && (
        <div className={`${configStyles.callout} ${configStyles.calloutWarning}`} role="alert">
          {props.runError}
        </div>
      )}

      <div className={styles.labLayout}>
        <div className={styles.labMain}>
          <section className={`${configStyles.panel} ${configStyles.formPanel}`} aria-label="Settings">
            <div className={styles.labHeaderFields}>
              <label className={configStyles.field}>
                <span className={configStyles.label}>Lab name</span>
                <input
                  className={configStyles.input}
                  value={draft.config.name}
                  onChange={(e) => props.onConfigChange({ name: e.target.value })}
                  maxLength={80}
                />
              </label>
              <label className={configStyles.field}>
                <span className={configStyles.label}>Points</span>
                <input
                  className={configStyles.input}
                  type="number"
                  min={0}
                  value={draft.totalPoints}
                  onChange={(e) => props.onPointsChange(e.target.value)}
                />
              </label>
            </div>

            <GraderConfigFields
              draft={draft.config}
              onChange={props.onConfigChange}
              activeTab={props.activeTab}
              onTabChange={props.onTabChange}
              limits={limits}
              problems={problems}
              tabs={LAB_TABS}
              context="lab"
              setupExtra={
                <div className={configStyles.fieldGrid}>
                  <label className={`${configStyles.field} ${configStyles.fieldWide}`}>
                    <span className={configStyles.label}>Build command (optional)</span>
                    <textarea
                      className={`${configStyles.textarea} ${configStyles.mono}`}
                      value={draft.buildCommand}
                      onChange={(e) => props.onBuildCommandChange(e.target.value)}
                      placeholder="e.g. npm ci && npm run build"
                      spellCheck={false}
                    />
                    <span className={configStyles.hint}>
                      Like a step&apos;s build command: runs after setup with your grader zip unpacked,
                      and is saved into the grader&apos;s image.
                    </span>
                  </label>
                </div>
              }
            />

            <div className={`${styles.saveBar} ${styles.settingsSaveBar}`}>
              <span className={`${styles.saveState} ${props.isDirty ? styles.saveStateDirty : ''}`}>
                {nameProblem ?? problems[0]?.message ?? (props.isDirty ? 'Unsaved changes' : 'All changes saved')}
              </span>
              {props.isDirty && (
                <button type="button" className={configStyles.button} onClick={props.onDiscard} disabled={props.saving}>
                  Discard
                </button>
              )}
              <button
                type="button"
                className={`${configStyles.button} ${configStyles.buttonPrimary}`}
                onClick={props.onSave}
                disabled={!props.isDirty || props.saving || blocked}
              >
                {props.saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </section>

          <section className={configStyles.panel} aria-labelledby="contract-title">
            <h2 id="contract-title" className={configStyles.sectionTitle}>
              What your grader receives
            </h2>
            <ContractPreview draft={draft.config} />
          </section>
        </div>

        <aside className={styles.labRail}>
          <section className={configStyles.panel} aria-labelledby="grader-title">
            <h2 id="grader-title" className={configStyles.sectionTitle}>
              Grader
            </h2>
            <div className={styles.graderRow}>
              {lab.hasGrader ? (
                props.graderUrl ? (
                  <a href={props.graderUrl} className={`${styles.resultLink} ${styles.graderName}`}>
                    {lab.graderOriginalName ?? 'grader.zip'}
                  </a>
                ) : (
                  <span className={styles.graderName}>{lab.graderOriginalName ?? 'grader.zip'}</span>
                )
              ) : (
                <span className={configStyles.hint}>No grader yet. Upload the zip your steps would use.</span>
              )}
              <input
                ref={fileInput}
                type="file"
                accept=".zip"
                className={styles.fileInput}
                tabIndex={-1}
                aria-hidden="true"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) props.onUploadGrader(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                className={configStyles.button}
                onClick={() => fileInput.current?.click()}
                disabled={props.uploadingGrader}
              >
                {props.uploadingGrader ? 'Uploading...' : lab.hasGrader ? 'Replace zip' : 'Upload zip'}
              </button>
            </div>
            {props.graderError && (
              <p className={`${configStyles.hint} ${styles.resultError}`} role="alert">
                {props.graderError}
              </p>
            )}
          </section>

          <LabSamplesPanel
            samples={lab.samples}
            totalPoints={lab.totalPoints}
            hasGrader={lab.hasGrader}
            runHref={props.runHref}
            onRun={props.onRun}
            starting={props.starting || props.saving}
            onAddSample={props.onAddSample}
            onDeleteSample={props.onDeleteSample}
            busySampleId={props.busySampleId}
          />

          <section className={configStyles.panel} aria-labelledby="save-config-title">
            <h2 id="save-config-title" className={configStyles.sectionTitle}>
              Use it on a step
            </h2>
            <p className={configStyles.hint}>
              Save these settings as a grader config, then pick it on an autograded step.
              {draft.buildCommand.trim() && ' The build command goes on the step itself.'}
            </p>
            <form
              className={styles.graderRow}
              onSubmit={(e) => {
                e.preventDefault();
                props.onSaveAsConfig(configName);
              }}
            >
              <input
                className={configStyles.input}
                value={configName}
                onChange={(e) => setConfigName(e.target.value)}
                placeholder="New config name"
                maxLength={80}
                aria-label="New config name"
              />
              <button
                type="submit"
                className={configStyles.button}
                disabled={props.savingConfig || !configName.trim() || blocked}
              >
                Save as new config
              </button>
            </form>
            {lab.canUpdateSourceConfig && lab.sourceConfigName && (
              <div className={styles.saveBar}>
                <span className={styles.saveState}>Started from {lab.sourceConfigName}</span>
                <button
                  type="button"
                  className={configStyles.button}
                  onClick={props.onUpdateSourceConfig}
                  disabled={props.savingConfig || blocked}
                >
                  Update {lab.sourceConfigName}
                </button>
              </div>
            )}
            {props.configMessage && (
              <p className={configStyles.hint} role="status">
                {props.configMessage}
                {props.savedConfigHref && (
                  <>
                    {' '}
                    <Link href={props.savedConfigHref} className={styles.resultLink}>
                      Open it
                    </Link>
                  </>
                )}
              </p>
            )}
          </section>
        </aside>
      </div>

      <div className={styles.shellSection}>{props.shellPanel}</div>

      {props.addSampleModal}
    </div>
  );
}
