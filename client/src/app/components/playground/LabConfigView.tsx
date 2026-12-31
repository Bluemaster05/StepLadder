'use client';

import { useRef, useState, type ReactNode } from 'react';
import { GraderConfigFields } from '@/app/components/grader-configs/GraderConfigFields';
import { ContractPreview } from '@/app/components/grader-configs/GraderConfigParts';
import type {
  GraderConfigDraft,
  GraderConfigTab,
  GraderLimitsDto,
} from '@/app/components/grader-configs/types';
import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import { GraderCheckPanel } from './GraderCheckPanel';
import { LAB_TABS, labDraftProblems, labNameProblem, plural, type LabDraft, type LabDto } from './types';
import styles from './playground.module.css';

export interface LabConfigViewProps {
  lab: LabDto;
  limits: GraderLimitsDto | null;

  draft: LabDraft;
  onConfigChange: (patch: Partial<GraderConfigDraft>) => void;
  onBuildCommandChange: (value: string) => void;
  onPointsChange: (value: string) => void;
  activeTab: GraderConfigTab;
  onTabChange: (tab: GraderConfigTab) => void;
  isDirty: boolean;
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;

  onUploadGrader: (file: File) => void;
  uploadingGrader: boolean;
  graderUrl: string | null;

  onCheck: (sampleId: number) => void;
  checking: boolean;
  /** A run or check request is on its way. */
  starting: boolean;
  onConfirmCheck: () => void;
  confirmingCheck: boolean;
  runHref: (runId: number) => string;
  /** Whether the lab keeps student code in its own container. */
  isolated: boolean;
  /** Changes `isolated` (IsolatedOption). */
  isolatedOption: ReactNode;

  /** Save the settings as a new config. */
  onSaveAsConfig: (name: string) => void;
  /** Save the settings onto the config the lab started from. */
  onUpdateSourceConfig: () => void;
  savingConfig: boolean;

  /** Open "Save config and grader to a step". */
  onSaveToStep: () => void;
}

/**
 * The lab's Config tab: every grader setting (saved when you run), the contract the grader
 * gets, the grader zip, and saving the settings as a config for steps.
 */
export function LabConfigView(props: LabConfigViewProps) {
  const { lab, draft, limits } = props;
  const fileInput = useRef<HTMLInputElement>(null);
  // UI-only: the name typed for "Save as new config"
  const [configName, setConfigName] = useState('');

  const problems = labDraftProblems(draft, limits);
  const nameProblem = labNameProblem(draft);
  const blocked = problems.length > 0 || nameProblem !== null;

  return (
    <div className={styles.configTab}>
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
                  max={10000}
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
                      maxLength={4000}
                      onChange={(e) => props.onBuildCommandChange(e.target.value)}
                      placeholder="e.g. npm ci && npm run build"
                      spellCheck={false}
                    />
                    <span className={configStyles.hint}>
                      Runs after setup with the grader zip unpacked; saved into the grader image.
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
              Workspace layout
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
                <span className={configStyles.hint}>No grader zip uploaded.</span>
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
          </section>

          <GraderCheckPanel
            lab={lab}
            draft={draft}
            limits={limits}
            blocked={blocked || props.saving || props.uploadingGrader}
            onCheck={props.onCheck}
            checking={props.checking}
            starting={props.starting}
            onConfirm={props.onConfirmCheck}
            confirming={props.confirmingCheck}
            runHref={props.runHref}
            isolated={props.isolated}
            isolatedOption={props.isolatedOption}
          />

          <section className={configStyles.panel} aria-labelledby="save-config-title">
            <h2 id="save-config-title" className={configStyles.sectionTitle}>
              Apply to a step
            </h2>
            <p className={configStyles.hint}>
              Copy this lab&apos;s grader zip, build command, and settings onto an existing or new draft step.
            </p>
            <button
              type="button"
              className={`${configStyles.button} ${configStyles.buttonPrimary} ${styles.saveToStepButton}`}
              onClick={props.onSaveToStep}
              disabled={!lab.hasGrader || props.isDirty}
            >
              Save config and grader to a step
            </button>
            {(!lab.hasGrader || props.isDirty) && (
              <p className={configStyles.hint}>
                {!lab.hasGrader ? 'Upload a grader zip first.' : 'Save or discard pending changes before applying.'}
              </p>
            )}
            <p className={configStyles.hint}>
              Or save these settings as a reusable grader config.
              {draft.buildCommand.trim() && ' Build commands stay per-step.'}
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
                {lab.sourceConfigCheckedStepCount > 0 && (
                  <p className={`${configStyles.hint} ${styles.noMargin}`}>
                    Updating puts new submissions on {plural(lab.sourceConfigCheckedStepCount, 'checked step')} on hold
                    until {lab.sourceConfigCheckedStepCount === 1 ? 'it passes' : 'each passes'} the grader check again.
                  </p>
                )}
              </div>
            )}
          </section>
        </aside>
      </div>

    </div>
  );
}
