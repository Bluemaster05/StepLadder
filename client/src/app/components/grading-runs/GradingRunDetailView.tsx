'use client';

import Link from 'next/link';
import type { GradingRunDetailDto } from '@/lib/api/grading-runs.api';
import { formatDuration, useNow } from '@/app/components/grading-status';
import { RunStatusPill } from './RunStatusPill';
import { RunLogViewer } from './RunLogViewer';
import { RunDownloads } from './RunDownloads';
import {
  RUN_PHASE_LABELS,
  RUN_STATUS_LABELS,
  RUN_TRIGGER_LABELS,
  formatDateTime,
  formatScore,
  isRunActive,
  liveRunTimings,
  runLocationLabel,
} from './types';
import styles from './grading-runs.module.css';

export interface GradingRunDetailViewProps {
  run: GradingRunDetailDto | null;
  loading: boolean;
  error: string | null;
  backLinks: { href: string; label: string }[];
  runHref: (runId: number) => string;
  gradingPageHref: string | null;
  onRerun: () => void;
  isRerunning: boolean;
  rerunError: string | null;
  submissionFileUrl: string | null;
  graderFileUrl: string | null;
}

export function GradingRunDetailView({
  run,
  loading,
  error,
  backLinks,
  runHref,
  gradingPageHref,
  onRerun,
  isRerunning,
  rerunError,
  submissionFileUrl,
  graderFileUrl,
}: GradingRunDetailViewProps) {
  const now = useNow(run !== null && isRunActive(run.status));

  const header = (
    <>
      {backLinks.length > 0 && (
        <div className={styles.downloadButtons}>
          {backLinks.map((link) => (
            <Link key={link.href} href={link.href} className={styles.backLink}>
              <span aria-hidden="true">←</span> {link.label}
            </Link>
          ))}
        </div>
      )}
    </>
  );

  if (!run) {
    return (
      <div className={styles.container}>
        {header}
        {loading ? (
          <div className={styles.loadingState}>Loading grading run...</div>
        ) : (
          <div className={`${styles.callout} ${styles.calloutWarning}`} role="alert">
            {error ?? 'This grading run could not be found.'}
          </div>
        )}
      </div>
    );
  }

  const timings = liveRunTimings(run, now);
  const score = formatScore(run.finalScore, run.stepPoints);
  const wasCapped =
    run.reportedScore !== null && run.finalScore !== null && run.reportedScore > run.finalScore;
  // Backfilled runs predate logging: no worker, no output, no grader version
  const hasNoRecordedOutput =
    !isRunActive(run.status) && run.workerId === null && run.stdout === null && run.stderr === null;

  return (
    <div className={styles.container}>
      {header}

      <div className={styles.titleWrapper}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>Run #{run.id}</h1>
          <div className={styles.titleLine} aria-hidden="true" />
        </div>
        <p className={styles.subtitle}>{runLocationLabel(run)}</p>
      </div>

      <div className={styles.detailHeader}>
        <RunStatusPill status={run.status} />
        <span>
          {run.studentEmail}
          {run.isStaffSubmission && <span className={styles.staffTag}>staff</span>}
        </span>
        <span className={styles.notice} style={{ margin: 0 }}>
          {RUN_TRIGGER_LABELS[run.trigger]}
          {run.requestedByEmail ? ` by ${run.requestedByEmail}` : ''} · run {run.runNumber} of this
          submission
        </span>
        <div className={styles.detailActions}>
          {run.canRerun && (
            <button
              type="button"
              className={`${styles.button} ${styles.buttonPrimary}`}
              onClick={onRerun}
              disabled={isRerunning}
            >
              {isRerunning ? 'Re-queuing...' : 'Re-run grading'}
            </button>
          )}
          {gradingPageHref && (
            <Link href={gradingPageHref} className={styles.button}>
              Open grading page
            </Link>
          )}
        </div>
      </div>

      {rerunError && (
        <div className={`${styles.callout} ${styles.calloutWarning}`} role="alert">
          {rerunError}
        </div>
      )}
      {error && (
        <div className={`${styles.callout} ${styles.calloutWarning}`} role="alert">
          {error}
        </div>
      )}
      {run.graderChanged && (
        <div className={styles.callout}>
          This run used an older grading file than the step has now. Re-running grades it with the
          current grader.
        </div>
      )}
      {run.timedOut && (
        <div className={`${styles.callout} ${styles.calloutWarning}`}>
          The grader ran out of time and was stopped. Output up to that point is below.
        </div>
      )}
      {hasNoRecordedOutput && (
        <div className={styles.callout}>
          This run was recorded before grader output was saved, so there is no output or grader
          version for it.
        </div>
      )}

      <div className={styles.grid}>
        <section className={styles.panel} aria-labelledby="timeline-title">
          <h2 id="timeline-title" className={styles.sectionTitle}>
            Timeline
          </h2>
          <dl className={styles.facts}>
            <dt>Queued</dt>
            <dd>{formatDateTime(run.queuedAt)}</dd>
            <dt>Started</dt>
            <dd>
              {run.startedAt
                ? `${formatDateTime(run.startedAt)} (waited ${formatDuration(timings.queueWaitMs)})`
                : `Not yet (waiting ${formatDuration(timings.queueWaitMs)})`}
            </dd>
            <dt>Finished</dt>
            <dd>
              {run.finishedAt
                ? `${formatDateTime(run.finishedAt)}${timings.durationMs !== null ? ` (took ${formatDuration(timings.durationMs)})` : ''}`
                : timings.durationMs !== null
                  ? `Running for ${formatDuration(timings.durationMs)}`
                  : 'Not yet'}
            </dd>
            <dt>Worker</dt>
            <dd className={styles.mono}>{run.workerId ?? '–'}</dd>
            <dt>Image</dt>
            <dd className={styles.mono}>{run.image ?? '–'}</dd>
            <dt>Grader file</dt>
            <dd className={styles.mono}>{run.graderFileName ?? '–'}</dd>
          </dl>
        </section>

        <section className={styles.panel} aria-labelledby="result-title">
          <h2 id="result-title" className={styles.sectionTitle}>
            Result
          </h2>
          <dl className={styles.facts}>
            <dt>Status</dt>
            <dd>{RUN_STATUS_LABELS[run.status]}</dd>
            {run.errorReason && (
              <>
                <dt>Reason</dt>
                <dd className={styles.errorText}>{run.errorReason}</dd>
              </>
            )}
            {run.phase && (
              <>
                <dt>Failed while</dt>
                <dd>{RUN_PHASE_LABELS[run.phase]}</dd>
              </>
            )}
            <dt>Exit code</dt>
            <dd>{run.timedOut ? 'None (timed out)' : (run.exitCode ?? '–')}</dd>
            <dt>Grader reported</dt>
            <dd>{run.reportedScore ?? '–'}</dd>
            <dt>Final score</dt>
            <dd>
              {score ?? '–'}
              {wasCapped && (
                <span className={styles.cellSub}>
                  Capped: the grader reported {run.reportedScore}, but the step is worth{' '}
                  {run.stepPoints} points.
                </span>
              )}
            </dd>
          </dl>
        </section>
      </div>

      <section className={styles.section} aria-labelledby="output-title">
        <h2 id="output-title" className={styles.sectionTitle}>
          Grader output
        </h2>
        <RunLogViewer
          key={run.id}
          initialKey={run.status === 'ERROR' && run.stderr ? 'stderr' : 'stdout'}
          tabs={[
            {
              key: 'stdout',
              label: 'stdout',
              content: run.stdout,
              truncated: run.stdoutTruncated,
              emptyText: isRunActive(run.status) ? 'Output appears when the run finishes.' : 'Nothing was written to stdout.',
            },
            {
              key: 'stderr',
              label: 'stderr',
              content: run.stderr,
              truncated: run.stderrTruncated,
              emptyText: isRunActive(run.status) ? 'Output appears when the run finishes.' : 'Nothing was written to stderr.',
            },
            {
              key: 'out',
              label: 'out.json',
              content: run.rawOutput,
              emptyText: 'The grader did not write out/out.json, or the run did not get that far.',
            },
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
        <section className={styles.section} aria-labelledby="feedback-title">
          <h2 id="feedback-title" className={styles.sectionTitle}>
            Feedback the student sees
          </h2>
          {/* Grader output is untrusted: an empty sandbox blocks scripts and isolates the origin */}
          <iframe
            className={styles.feedbackFrame}
            sandbox=""
            srcDoc={run.feedbackHtml}
            title="Feedback preview"
          />
          <details>
            <summary className={styles.notice}>HTML source</summary>
            <pre className={styles.logPre}>{run.feedbackHtml}</pre>
          </details>
        </section>
      )}

      <section className={styles.section} aria-labelledby="files-title">
        <h2 id="files-title" className={styles.sectionTitle}>
          Files
        </h2>
        {run.submissionText !== null ? (
          <>
            <p className={styles.notice}>What the student submitted:</p>
            <pre className={styles.logPre}>{run.submissionText || '(empty)'}</pre>
            <RunDownloads
              submissionUrl={null}
              graderUrl={graderFileUrl}
              graderUnavailableReason={graderUnavailableReason(run)}
            />
          </>
        ) : (
          <RunDownloads
            submissionUrl={submissionFileUrl}
            graderUrl={graderFileUrl}
            graderUnavailableReason={graderUnavailableReason(run)}
          />
        )}
      </section>

      <section className={styles.section} aria-labelledby="runs-title">
        <h2 id="runs-title" className={styles.sectionTitle}>
          Runs of this submission
        </h2>
        <ul className={styles.siblingList}>
          {run.submissionRuns.map((sibling) => (
            <li
              key={sibling.id}
              className={`${styles.siblingItem} ${sibling.id === run.id ? styles.siblingCurrent : ''}`}
            >
              <RunStatusPill status={sibling.status} />
              {sibling.id === run.id ? (
                <span>Run {sibling.runNumber} (this run)</span>
              ) : (
                <Link href={runHref(sibling.id)} className={styles.backLink} style={{ margin: 0 }}>
                  Run {sibling.runNumber}
                </Link>
              )}
              <span className={styles.cellSub} style={{ margin: 0 }}>
                {RUN_TRIGGER_LABELS[sibling.trigger]} · {formatDateTime(sibling.queuedAt)}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function graderUnavailableReason(run: GradingRunDetailDto): string | null {
  if (run.graderFileAvailable) return null;
  if (!run.graderFileName) return 'This run did not record which grader it used.';
  return 'This grading file has since been replaced, so it can no longer be downloaded.';
}
