'use client';

import { PanelSkeleton } from '@/app/components/grading-runs/DetailSkeletons';
import { SkeletonRegion } from '@/app/components/skeleton';
import type { ReactNode } from 'react';
import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import { RUN_STATUS_LABELS } from '@/app/components/grading-runs/types';
import { formatScore, runKindLabel, type LabRunSummaryDto } from './types';
import styles from './playground.module.css';
import { LoadError } from '@/app/components/load-error';

export interface LabRunnerViewProps {
  /** The samples, with run buttons and their latest results (LabSamplesPanel). */
  samplesPanel: ReactNode;
  /** Whether the sandbox process, which does the runs, is up. */
  sandboxRunning: boolean;
  /** The selected sample, or null when there are none. */
  sampleName: string | null;
  /** Its runs, newest first. */
  runs: LabRunSummaryDto[];
  selectedRunId: number | null;
  onSelectRun: (runId: number) => void;
  /** The selected run (RunDetailView), or null for none. */
  detail: ReactNode;
  detailLoading: boolean;
  detailError: string | null;
  onRetryDetail: () => void;
}

function runLabel(run: LabRunSummaryDto): string {
  const when = new Date(run.queuedAt).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  const result = run.score !== null ? formatScore(run.score) : RUN_STATUS_LABELS[run.status];
  const kind = runKindLabel(run)?.toLowerCase();
  return `#${run.id} · ${when} · ${result}${kind ? ` · ${kind}` : ''}`;
}

/** Run the samples and read the results: samples on the left, the chosen run on the right. */
export function LabRunnerView(props: LabRunnerViewProps) {
  return (
    <div className={styles.runnerLayout}>
      <div className={styles.runnerSide}>
        {!props.sandboxRunning && (
          <div className={`${configStyles.callout} ${configStyles.calloutWarning}`} role="status">
            The playground sandbox isn&apos;t running. Ask an admin to start it.
          </div>
        )}
        {props.samplesPanel}
      </div>

      <section className={styles.runnerMain} aria-label="Run">
        {props.sampleName === null ? (
          <div className={configStyles.emptyState}>Add a sample, then run it to see the results here.</div>
        ) : (
          <>
            <div className={styles.runnerHeader}>
              <h2 className={configStyles.sectionTitle}>{props.sampleName}</h2>
              {props.runs.length > 0 && (
                <label className={styles.runPicker}>
                  <span className={configStyles.label}>Run</span>
                  <select
                    className={configStyles.select}
                    value={props.selectedRunId ?? ''}
                    onChange={(e) => props.onSelectRun(Number(e.target.value))}
                  >
                    {props.runs.map((run) => (
                      <option key={run.id} value={run.id}>
                        {runLabel(run)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {props.detailError ? (
              <LoadError message={props.detailError} onRetry={props.onRetryDetail} />
            ) : props.detail ? (
              props.detail
            ) : props.detailLoading ? (
              <SkeletonRegion label="Loading run...">
                <PanelSkeleton facts={4} />
                <PanelSkeleton boxHeight="200px" />
              </SkeletonRegion>
            ) : (
              <div className={configStyles.emptyState}>This sample hasn&apos;t been run yet.</div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
