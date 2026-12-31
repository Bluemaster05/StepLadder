'use client';

import { useState } from 'react';
import { AppLink } from '@/app/components/app-link';
import { RunStatusPill } from '@/app/components/grading-runs/RunStatusPill';
import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import { DisabledReason, TIPS } from '@/app/components/tooltip';
import {
  SAMPLE_KIND_LABELS,
  formatScore,
  isLabRunActive,
  labRunResultLabel,
  runKindLabel,
  scoreMatchesExpected,
  type LabSampleDto,
} from './types';
import styles from './playground.module.css';

export interface LabSamplesPanelProps {
  samples: LabSampleDto[];
  totalPoints: number;
  hasGrader: boolean;
  runHref: (runId: number) => string;
  /** Runs the given samples, or all of them. Saves unsaved settings first. */
  onRun: (sampleIds?: number[]) => void;
  /** Runs keep student code in its own container. */
  isolated: boolean;
  onIsolatedChange: (isolated: boolean) => void;
  /** A run request is on its way. */
  starting: boolean;
  onAddSample: () => void;
  onDeleteSample: (sampleId: number) => void;
  /** Where a sample downloads from: its upload, or its text as .txt. */
  sampleDownloadHref: (sampleId: number) => string;
  /** Opens the dialog that swaps a sample's file or edits its text. */
  onReplaceSample: (sampleId: number) => void;
  busySampleId: number | null;
  /** The sample whose runs are shown beside the list. */
  selectedSampleId?: number | null;
  onSelectSample?: (sampleId: number) => void;
}

export function LabSamplesPanel({
  samples,
  totalPoints,
  hasGrader,
  runHref,
  onRun,
  isolated,
  onIsolatedChange,
  starting,
  onAddSample,
  onDeleteSample,
  sampleDownloadHref,
  onReplaceSample,
  busySampleId,
  selectedSampleId = null,
  onSelectSample,
}: LabSamplesPanelProps) {
  // UI-only: which sample is waiting for delete confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const canRun = hasGrader && !starting;
  const needsGrader = hasGrader ? null : TIPS.needsGraderZip;

  return (
    <section className={configStyles.panel} aria-labelledby="samples-title">
      <div className={styles.panelHeader}>
        <h2 id="samples-title" className={configStyles.sectionTitle}>
          Samples
        </h2>
        <div className={styles.graderRow}>
          <button type="button" className={configStyles.button} onClick={onAddSample}>
            Add sample
          </button>
          <DisabledReason reason={needsGrader}>
            <button
              type="button"
              className={`${configStyles.button} ${configStyles.buttonPrimary}`}
              onClick={() => onRun()}
              disabled={!canRun || samples.length === 0}
            >
              {starting ? 'Starting...' : 'Run all'}
            </button>
          </DisabledReason>
        </div>
      </div>

      <label className={`${configStyles.checkboxOption} ${styles.isolatedOption}`}>
        <input type="checkbox" checked={isolated} onChange={(e) => onIsolatedChange(e.target.checked)} />
        {/* COPY-AUDIT: claude-opus */}
        Run student code in its own container
      </label>

      {samples.length === 0 ? (
        <p className={configStyles.hint}>Add sample submissions to test your grader.</p>
      ) : (
        <ul className={styles.sampleList}>
          {samples.map((sample) => {
            const run = sample.latestRun;
            const match = scoreMatchesExpected(run, sample.expectedScore);
            return (
              <li
                key={sample.id}
                className={`${styles.sampleRow} ${sample.id === selectedSampleId ? styles.sampleRowSelected : ''}`}
              >
                {onSelectSample ? (
                  <button
                    type="button"
                    className={`${styles.sampleName} ${styles.sampleSelect}`}
                    onClick={() => onSelectSample(sample.id)}
                    aria-pressed={sample.id === selectedSampleId}
                  >
                    {sample.name}
                  </button>
                ) : (
                  <span className={styles.sampleName}>{sample.name}</span>
                )}
                <div className={styles.sampleActions}>
                  <DisabledReason reason={needsGrader}>
                    <button
                      type="button"
                      className={`${configStyles.button} ${styles.smallButton}`}
                      onClick={() => onRun([sample.id])}
                      disabled={!canRun || isLabRunActive(run)}
                    >
                      Run
                    </button>
                  </DisabledReason>
                  <a
                    href={sampleDownloadHref(sample.id)}
                    download
                    className={`${configStyles.button} ${styles.smallButton}`}
                    title={sample.kind === 'TEXT' ? 'Download the answer as a .txt file' : 'Download the uploaded file'}
                    aria-label={`Download ${sample.name}`}
                  >
                    Download
                  </a>
                  <button
                    type="button"
                    className={`${configStyles.button} ${styles.smallButton}`}
                    onClick={() => onReplaceSample(sample.id)}
                    disabled={busySampleId === sample.id}
                    title={sample.kind === 'TEXT' ? 'Edit the answer' : 'Upload a new file in its place'}
                    aria-label={`${sample.kind === 'TEXT' ? 'Edit' : 'Replace'} ${sample.name}`}
                  >
                    {sample.kind === 'TEXT' ? 'Edit' : 'Replace'}
                  </button>
                  {confirmDeleteId === sample.id ? (
                    <>
                      <button
                        type="button"
                        className={`${configStyles.button} ${configStyles.buttonDanger} ${styles.smallButton}`}
                        onClick={() => {
                          setConfirmDeleteId(null);
                          onDeleteSample(sample.id);
                        }}
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        className={`${configStyles.button} ${styles.smallButton}`}
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Keep
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className={`${configStyles.button} ${styles.smallButton}`}
                      onClick={() => setConfirmDeleteId(sample.id)}
                      disabled={busySampleId === sample.id}
                      aria-label={`Delete ${sample.name}`}
                    >
                      ×
                    </button>
                  )}
                </div>
                <div className={styles.sampleMeta}>
                  <span className={configStyles.tag}>{SAMPLE_KIND_LABELS[sample.kind]}</span>
                  {sample.originalName && <span className={styles.graderName}>{sample.originalName}</span>}
                  {sample.expectedScore !== null && (
                    <span className={match === false ? styles.expectMiss : match ? styles.expectMatch : undefined}>
                      expects {formatScore(sample.expectedScore)}
                      {match === false && run?.score != null && ` (got ${formatScore(run.score)})`}
                    </span>
                  )}
                </div>
                {run && (
                  <div className={styles.sampleMeta}>
                    <RunStatusPill status={run.status} />
                    {runKindLabel(run) && <span>{runKindLabel(run)}</span>}
                    <AppLink
                      href={runHref(run.id)}
                      className={run.status === 'ERROR' ? `${styles.resultLink} ${styles.resultError}` : styles.resultLink}
                    >
                      {labRunResultLabel(run, totalPoints)}
                    </AppLink>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
