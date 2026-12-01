'use client';

import type { ReactNode } from 'react';
import { RunStatusPill } from '@/app/components/grading-runs/RunStatusPill';
import { RunLogViewer } from '@/app/components/grading-runs/RunLogViewer';
import { RunActivity } from '@/app/components/grading-runs/RunActivity';
import { useFrameThemeStyle } from '@/app/components/grading-runs/useFrameThemeStyle';
import { RUN_PHASE_LABELS, RUN_STATUS_LABELS } from '@/app/components/grading-runs/types';
import { formatDuration } from '@/app/components/grading-status/types';
import runStyles from '@/app/components/grading-runs/grading-runs.module.css';
import { CheckpointBrowser, type CheckpointBrowserProps } from './CheckpointBrowser';
import {
  formatScore,
  isLabRunActive,
  labRunActivityLabel,
  type LabRunDetailDto,
  type LiveRunOutput,
} from './types';
import styles from './playground.module.css';

export interface RunDetailViewProps {
  run: LabRunDetailDto;
  totalPoints: number | null;
  expectedScore: number | null;
  /** What the grader has printed so far, while the run is going. */
  liveOutput: LiveRunOutput;
  /** The workspace as the run saved it. */
  checkpointBrowser: CheckpointBrowserProps;
  /** Whether it ran on the lab's current settings (SettingsStatus). */
  settingsStatus?: ReactNode;
  /** Buttons beside the status, e.g. Run again. */
  actions?: ReactNode;
}

/**
 * One playground run: its result, the grader's output (live while it runs), the feedback a
 * student would see, and the workspace before and after. The Runner tab and the shell's run
 * details both show it.
 */
export function RunDetailView({
  run,
  totalPoints,
  expectedScore,
  liveOutput,
  checkpointBrowser,
  settingsStatus,
  actions,
}: RunDetailViewProps) {
  const frameStyle = useFrameThemeStyle();
  const active = isLabRunActive(run);
  const snapshot = run.configSnapshot;
  const waitingText =
    run.status === 'QUEUED' || run.phase !== 'RUN'
      ? 'Output shows here as soon as the grader starts.'
      : 'Nothing yet. Output shows here as the grader prints it.';
  const missedExpected = expectedScore !== null && run.score !== null && run.score !== expectedScore;

  return (
    <div className={styles.runDetail}>
      <div className={runStyles.detailHeader}>
        <RunStatusPill status={run.status} />
        <span className={`${runStyles.notice} ${runStyles.noMargin}`}>
          {active ? labRunActivityLabel(run) : `${run.sampleName} · run #${run.id}`}
          {run.agentName && ` · started by agent "${run.agentName}"`}
        </span>
        {actions && <div className={runStyles.detailActions}>{actions}</div>}
      </div>

      {settingsStatus}

      {run.timedOut && (
        <div className={`${runStyles.callout} ${runStyles.calloutWarning}`}>
          The grader ran out of time and was stopped. Output up to that point is below.
        </div>
      )}

      <section className={runStyles.panel} aria-label="Result">
        <dl className={`${runStyles.facts} ${styles.resultFacts}`}>
          <dt>Status</dt>
          <dd>{RUN_STATUS_LABELS[run.status]}</dd>
          <dt>Score</dt>
          <dd className={missedExpected ? styles.expectMiss : undefined}>
            {run.score === null ? '–' : `${formatScore(run.score)}${totalPoints === null ? '' : ` / ${totalPoints}`}`}
            {expectedScore !== null && ` (expected ${formatScore(expectedScore)})`}
          </dd>
          {run.errorReason && (
            <>
              <dt>Reason</dt>
              <dd className={runStyles.errorText}>{run.errorReason}</dd>
            </>
          )}
          {run.phase && !active && (
            <>
              <dt>Failed while</dt>
              <dd>{RUN_PHASE_LABELS[run.phase]}</dd>
            </>
          )}
          <dt>Exit code</dt>
          <dd>{run.timedOut ? 'None (timed out)' : (run.exitCode ?? '–')}</dd>
          {run.durationMs !== null && (
            <>
              <dt>Took</dt>
              <dd>{formatDuration(run.durationMs)}</dd>
            </>
          )}
        </dl>
      </section>

      <section className={runStyles.panel} aria-labelledby={`output-title-${run.id}`}>
        <h3 id={`output-title-${run.id}`} className={runStyles.sectionTitle}>
          Grader output
        </h3>
        <RunLogViewer
          key={`${run.id}-${run.status}`}
          initialKey={run.status === 'ERROR' && run.stderr ? 'stderr' : 'stdout'}
          tabs={[
            {
              key: 'stdout',
              label: 'stdout',
              content: active ? liveOutput.stdout || null : run.stdout,
              truncated: active ? liveOutput.stdoutTruncated : run.stdoutTruncated,
              live: active,
              emptyText: active ? waitingText : 'Nothing was written to stdout.',
            },
            {
              key: 'stderr',
              label: 'stderr',
              content: active ? liveOutput.stderr || null : run.stderr,
              truncated: active ? liveOutput.stderrTruncated : run.stderrTruncated,
              live: active,
              emptyText: active ? waitingText : 'Nothing was written to stderr.',
            },
            {
              key: 'out',
              label: snapshot?.outputFilePath.split('/').pop() ?? 'out.json',
              content: run.rawOutput,
              emptyText: 'The grader did not write its output file, or the run did not get that far.',
            },
            ...(run.report !== null || snapshot?.reportFilePath
              ? [
                  {
                    key: 'report',
                    label: 'Report',
                    content: run.report,
                    truncated: run.reportTruncated,
                    emptyText: 'The grader did not write a report file.',
                  },
                ]
              : []),
            {
              key: 'error',
              label: 'Error detail',
              content: run.errorDetail,
              emptyText: 'No error was recorded.',
            },
          ]}
        />
      </section>

      {run.feedbackHtml && (
        <section className={runStyles.panel} aria-labelledby={`feedback-title-${run.id}`}>
          <h3 id={`feedback-title-${run.id}`} className={runStyles.sectionTitle}>
            Feedback a student would see
          </h3>
          {/* Grader output is untrusted: an empty sandbox blocks scripts and isolates the origin */}
          <iframe
            className={runStyles.feedbackFrame}
            sandbox=""
            srcDoc={`${frameStyle}${run.feedbackHtml}`}
            title="Feedback preview"
          />
          <details>
            <summary className={runStyles.notice}>HTML source</summary>
            <pre className={runStyles.logPre}>{run.feedbackHtml}</pre>
          </details>
        </section>
      )}

      <section className={runStyles.panel} aria-labelledby={`files-title-${run.id}`}>
        <h3 id={`files-title-${run.id}`} className={runStyles.sectionTitle}>
          Workspace files
        </h3>
        <CheckpointBrowser {...checkpointBrowser} />
      </section>

      {run.activityStatus !== 'NOT_REQUESTED' && (
        <section className={runStyles.panel} aria-labelledby={`activity-title-${run.id}`}>
          <h3 id={`activity-title-${run.id}`} className={runStyles.sectionTitle}>
            Activity
          </h3>
          <RunActivity status={run.activityStatus} summary={run.activitySummary} bytes={null} fileUrl={null} />
        </section>
      )}
    </div>
  );
}
