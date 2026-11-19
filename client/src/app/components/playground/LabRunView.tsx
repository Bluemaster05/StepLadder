'use client';

import Link from 'next/link';
import { RunStatusPill } from '@/app/components/grading-runs/RunStatusPill';
import { RunLogViewer } from '@/app/components/grading-runs/RunLogViewer';
import { RunActivity } from '@/app/components/grading-runs/RunActivity';
import { useFrameThemeStyle } from '@/app/components/grading-runs/useFrameThemeStyle';
import { RUN_PHASE_LABELS, RUN_STATUS_LABELS } from '@/app/components/grading-runs/types';
import { formatDuration } from '@/app/components/grading-status/types';
import runStyles from '@/app/components/grading-runs/grading-runs.module.css';
import {
  formatScore,
  isLabRunActive,
  labRunActivityLabel,
  type LabRunDetailDto,
  type LiveRunOutput,
} from './types';
import { CheckpointBrowser, type CheckpointBrowserProps } from './CheckpointBrowser';

export interface LabRunViewProps {
  run: LabRunDetailDto | null;
  loading: boolean;
  error: string | null;
  labHref: string;
  labName: string | null;
  totalPoints: number | null;
  expectedScore: number | null;
  onRunAgain: () => void;
  runningAgain: boolean;
  /** The workspace as the run saved it. */
  checkpointBrowser: CheckpointBrowserProps;
  /** What the grader has printed so far, while the run is going. */
  liveOutput: LiveRunOutput;
}

/** One playground run: what the grader printed and wrote, and the settings it ran with. */
export function LabRunView({
  run,
  loading,
  error,
  labHref,
  labName,
  totalPoints,
  expectedScore,
  onRunAgain,
  runningAgain,
  checkpointBrowser,
  liveOutput,
}: LabRunViewProps) {
  const frameStyle = useFrameThemeStyle();
  const back = (
    <Link href={labHref} className={runStyles.backLink}>
      <span aria-hidden="true">←</span> {labName ? `Back to ${labName}` : 'Back to the lab'}
    </Link>
  );

  if (!run) {
    return (
      <div className={runStyles.container}>
        {back}
        {loading ? (
          <div className={runStyles.loadingState}>Loading run...</div>
        ) : (
          <div className={`${runStyles.callout} ${runStyles.calloutWarning}`} role="alert">
            {error ?? 'This run could not be found.'}
          </div>
        )}
      </div>
    );
  }

  const active = isLabRunActive(run);
  const snapshot = run.configSnapshot;
  const waitingText =
    run.status === 'QUEUED' || run.phase !== 'RUN'
      ? 'Output shows here as soon as the grader starts.'
      : 'Nothing yet. Output shows here as the grader prints it.';

  return (
    <div className={runStyles.container}>
      {back}

      <div className={runStyles.titleWrapper}>
        <div className={runStyles.titleRow}>
          <h1 className={runStyles.title}>{run.sampleName}</h1>
          <div className={runStyles.titleLine} aria-hidden="true" />
        </div>
        <p className={runStyles.subtitle}>Playground run #{run.id}</p>
      </div>

      <div className={runStyles.detailHeader}>
        <RunStatusPill status={run.status} />
        {active && <span className={`${runStyles.notice} ${runStyles.noMargin}`}>{labRunActivityLabel(run)}</span>}
        <div className={runStyles.detailActions}>
          <button
            type="button"
            className={`${runStyles.button} ${runStyles.buttonPrimary}`}
            onClick={onRunAgain}
            disabled={runningAgain || active}
            title="Run this sample again with the lab's current settings"
          >
            {runningAgain ? 'Starting...' : 'Run again'}
          </button>
        </div>
      </div>

      {error && (
        <div className={`${runStyles.callout} ${runStyles.calloutWarning}`} role="alert">
          {error}
        </div>
      )}
      {run.timedOut && (
        <div className={`${runStyles.callout} ${runStyles.calloutWarning}`}>
          The grader ran out of time and was stopped. Output up to that point is below.
        </div>
      )}

      <div className={runStyles.detailLayout}>
        <div className={runStyles.detailMain}>
          <section className={runStyles.panel} aria-labelledby="result-title">
            <h2 id="result-title" className={runStyles.sectionTitle}>
              Result
            </h2>
            <dl className={runStyles.facts}>
              <dt>Status</dt>
              <dd>{RUN_STATUS_LABELS[run.status]}</dd>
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
              <dt>Score</dt>
              <dd>
                {run.score === null ? '–' : formatScore(run.score)}
                {totalPoints !== null && run.score !== null && ` / ${totalPoints}`}
                {expectedScore !== null && (
                  <span className={runStyles.cellSub}>Expected {formatScore(expectedScore)}</span>
                )}
                {totalPoints !== null && run.score !== null && run.score > totalPoints && (
                  <span className={runStyles.cellSub}>
                    More than the lab&apos;s points: a step would cap it at {totalPoints}.
                  </span>
                )}
              </dd>
              {run.durationMs !== null && (
                <>
                  <dt>Took</dt>
                  <dd>{formatDuration(run.durationMs)}</dd>
                </>
              )}
            </dl>
          </section>

          <section className={runStyles.panel} aria-labelledby="output-title">
            <h2 id="output-title" className={runStyles.sectionTitle}>
              Grader output
            </h2>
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

          <section className={runStyles.panel} aria-labelledby="files-title">
            <h2 id="files-title" className={runStyles.sectionTitle}>
              Workspace files
            </h2>
            <CheckpointBrowser {...checkpointBrowser} />
          </section>

          {run.feedbackHtml && (
            <section className={runStyles.panel} aria-labelledby="feedback-title">
              <h2 id="feedback-title" className={runStyles.sectionTitle}>
                Feedback a student would see
              </h2>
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

          {run.activityStatus !== 'NOT_REQUESTED' && (
            <section className={runStyles.panel} aria-labelledby="activity-title">
              <h2 id="activity-title" className={runStyles.sectionTitle}>
                Activity
              </h2>
              <RunActivity status={run.activityStatus} summary={run.activitySummary} bytes={null} fileUrl={null} />
            </section>
          )}
        </div>

        <aside className={runStyles.detailRail}>
          {snapshot && (
            <section className={runStyles.panel} aria-labelledby="config-title">
              <h2 id="config-title" className={runStyles.sectionTitle}>
                Settings this run used
              </h2>
              <dl className={runStyles.facts}>
                <dt>Image</dt>
                <dd className={runStyles.mono}>{snapshot.image}</dd>
                <dt>Network</dt>
                <dd>{snapshot.networkAccess === 'NONE' ? 'No network access' : 'Full internet access'}</dd>
                <dt>Time limit</dt>
                <dd>
                  {snapshot.timeoutSeconds}s
                  {snapshot.requestedTimeoutSeconds > snapshot.timeoutSeconds &&
                    ` (asked for ${snapshot.requestedTimeoutSeconds}s; capped by the platform limit)`}
                </dd>
                <dt>Memory limit</dt>
                <dd>
                  {snapshot.memoryMb} MB
                  {snapshot.requestedMemoryMb > snapshot.memoryMb &&
                    ` (asked for ${snapshot.requestedMemoryMb} MB; capped by the platform limit)`}
                </dd>
                <dt>Command</dt>
                <dd className={runStyles.mono}>
                  {snapshot.command} (from /workspace/{snapshot.workingDir === '.' ? '' : snapshot.workingDir})
                </dd>
                {snapshot.setupCommand && (
                  <>
                    <dt>Setup</dt>
                    <dd className={runStyles.mono}>{snapshot.setupCommand}</dd>
                  </>
                )}
                {snapshot.buildCommand && (
                  <>
                    <dt>Build</dt>
                    <dd className={runStyles.mono}>{snapshot.buildCommand}</dd>
                  </>
                )}
                <dt>Folders</dt>
                <dd className={runStyles.mono}>
                  grader: {snapshot.graderDir} · student: {snapshot.studentDir}
                </dd>
                <dt>Files</dt>
                <dd className={runStyles.mono}>
                  in: {snapshot.inputFilePath} · out: {snapshot.outputFilePath}
                  {snapshot.reportFilePath ? ` · report: ${snapshot.reportFilePath}` : ''}
                </dd>
                {run.imageTag && (
                  <>
                    <dt>Image tag</dt>
                    <dd className={runStyles.mono}>{run.imageTag}</dd>
                  </>
                )}
              </dl>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
