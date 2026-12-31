'use client';

import { DetailPageSkeleton } from './DetailSkeletons';
import { useState } from 'react';
import { AppLink } from '@/app/components/app-link';
import { LoadError } from '@/app/components/load-error';
import type { GradingRunDetailDto } from '@/lib/api/grading-runs.api';
import { formatDuration, useNow } from '@/app/components/grading-status';
import { InfoTip, TIPS, TipText } from '@/app/components/tooltip';
import { RunStatusPill } from './RunStatusPill';
import { useFrameThemeStyle } from './useFrameThemeStyle';
import { RunLogViewer } from './RunLogViewer';
import { RunDownloads } from './RunDownloads';
import { RunActivity } from './RunActivity';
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
  /** Loads it again; undefined when that would not help. */
  onRetry: (() => void) | undefined;
  backLinks: { href: string; label: string }[];
  runHref: (runId: number) => string;
  /** The page of the submission this run graded. */
  submissionHref: string | null;
  gradingPageHref: string | null;
  onRerun: () => void;
  isRerunning: boolean;
  submissionFileUrl: string | null;
  graderFileUrl: string | null;
  activityFileUrl: string | null;
  /** TAs can't open grader configs, so the config name is plain text for them. */
  canOpenConfig: boolean;
}

export function GradingRunDetailView({
  run,
  loading,
  error,
  onRetry,
  backLinks,
  runHref,
  submissionHref,
  gradingPageHref,
  onRerun,
  isRerunning,
  submissionFileUrl,
  graderFileUrl,
  activityFileUrl,
  canOpenConfig,
}: GradingRunDetailViewProps) {
  const now = useNow(run !== null && isRunActive(run.status));
  const frameStyle = useFrameThemeStyle();
  // UI-only: re-running a graded submission replaces its grade, so it asks first
  const [confirmingRerun, setConfirmingRerun] = useState(false);

  const header = (
    <>
      {backLinks.length > 0 && (
        <div className={styles.downloadButtons}>
          {backLinks.map((link) => (
            <AppLink key={link.href} href={link.href} className={styles.backLink}>
              <span aria-hidden="true">←</span> {link.label}
            </AppLink>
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
          <DetailPageSkeleton
            label="Loading grading run..."
            main={[{ facts: 4 }, { boxHeight: '260px' }]}
            rail={[{ facts: 5 }, { boxHeight: '36px' }, { facts: 5 }]}
          />
        ) : (
          <LoadError message={error ?? 'This grading run could not be found.'} onRetry={onRetry} />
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
  // The latest run's status is the submission's
  const submissionGraded = run.submissionRuns[0]?.status === 'GRADED';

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
        <RunStatusPill status={run.status} queuePosition={run.queuePosition} queuedAt={run.queuedAt} nowMs={now} />
        <span>
          {run.studentName ? `${run.studentName} (${run.studentEmail})` : run.studentEmail}
          {run.isStaffSubmission && (
            <TipText tip={TIPS.staffSubmission} className={styles.staffTag}>
              staff
            </TipText>
          )}
        </span>
        <span className={`${styles.notice} ${styles.noMargin}`}>
          {run.trigger === 'RETRY_AFTER_CRASH' ? (
            <TipText tip={TIPS.retryAfterCrash}>{RUN_TRIGGER_LABELS[run.trigger]}</TipText>
          ) : (
            RUN_TRIGGER_LABELS[run.trigger]
          )}
          {run.requestedByName || run.requestedByEmail
            ? ` by ${run.requestedByName || run.requestedByEmail}`
            : ''} · run {run.runNumber} of{' '}
          {submissionHref ? (
            <AppLink href={submissionHref} className={`${styles.backLink} ${styles.noMargin}`}>
              submission #{run.submissionId}
            </AppLink>
          ) : (
            'this submission'
          )}
        </span>
        <div className={styles.detailActions}>
          {run.canRerun &&
            (confirmingRerun ? (
              <>
                <button
                  type="button"
                  className={`${styles.button} ${styles.buttonPrimary}`}
                  onClick={() => {
                    setConfirmingRerun(false);
                    onRerun();
                  }}
                >
                  Re-run and replace the grade
                </button>
                <button type="button" className={styles.button} onClick={() => setConfirmingRerun(false)}>
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                className={`${styles.button} ${styles.buttonPrimary}`}
                onClick={submissionGraded ? () => setConfirmingRerun(true) : onRerun}
                disabled={isRerunning}
                title="Re-run with the current grader (does not count toward attempt limit)."
              >
                {isRerunning ? 'Re-queuing...' : 'Re-run grading'}
              </button>
            ))}
          {gradingPageHref && (
            <AppLink href={gradingPageHref} className={styles.button}>
              Open grading page
            </AppLink>
          )}
        </div>
      </div>

      {run.graderChanged && (
        <div className={styles.callout}>
          Graded with an older grader file.
        </div>
      )}
      {run.timedOut && (
        <div className={`${styles.callout} ${styles.calloutWarning}`}>
          Grader timed out. Partial output is shown below.
        </div>
      )}
      {hasNoRecordedOutput && (
        <div className={styles.callout}>
          Output and grader version were not recorded for this run.
        </div>
      )}

      <div className={styles.detailLayout}>
        <div className={styles.detailMain}>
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
                  <dt>
                    Exit code <InfoTip label="Exit code">{TIPS.exitCode}</InfoTip>
                  </dt>
                  <dd>{run.timedOut ? 'None (timed out)' : (run.exitCode ?? '–')}</dd>
                  <dt>
                    Grader reported <InfoTip label="Grader reported">{TIPS.graderReported}</InfoTip>
                  </dt>
                  <dd>{run.reportedScore ?? '–'}</dd>
                  <dt>Final score</dt>
                  <dd>
                    {score ?? '–'}
                    {wasCapped && (
                      <span className={styles.cellSub}>
                        Capped at {run.stepPoints} (grader reported {run.reportedScore}).
                      </span>
                    )}
                  </dd>
                </dl>
              </section>
          <section className={styles.panel} aria-labelledby="output-title">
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
                  label: run.configSnapshot?.outputFilePath.split('/').pop() ?? 'out.json',
                  content: run.rawOutput,
                  emptyText: 'No output file written.',
                },
                ...(run.report !== null || run.configSnapshot?.reportFilePath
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
            <section className={styles.panel} aria-labelledby="feedback-title">
              <h2 id="feedback-title" className={styles.sectionTitle}>
                Student feedback
              </h2>
              {/* Grader output is untrusted: an empty sandbox blocks scripts and isolates the origin */}
              <iframe
                className={styles.feedbackFrame}
                sandbox=""
                srcDoc={`${frameStyle}${run.feedbackHtml}`}
                title="Feedback preview"
              />
              <details>
                <summary className={styles.notice}>HTML source</summary>
                <pre className={styles.logPre}>{run.feedbackHtml}</pre>
              </details>
            </section>
          )}
          {run.activityStatus !== 'NOT_REQUESTED' && (
            <section className={styles.panel} aria-labelledby="activity-title">
              <h2 id="activity-title" className={styles.sectionTitle}>
                Activity
              </h2>
              <RunActivity
                status={run.activityStatus}
                summary={run.activitySummary}
                bytes={run.activityBytes}
                fileUrl={activityFileUrl}
              />
            </section>
          )}
        </div>

        <aside className={styles.detailRail}>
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
                  <dt>
                    {/* COPY-AUDIT: claude-opus */}
                    Isolated <InfoTip label="Isolated">{TIPS.isolated}</InfoTip>
                  </dt>
                  {/* COPY-AUDIT: claude-opus */}
                  <dd>{run.isolated ? 'Yes' : 'No, not tamper-resistant'}</dd>
                  <dt>Image</dt>
                  <dd className={styles.mono}>{run.image ?? '–'}</dd>
                  {run.imageBuildId !== null && run.imageTag && (
                    <>
                      <dt>Built image</dt>
                      <dd className={styles.mono}>
                        {canOpenConfig && run.configSnapshot?.configId != null ? (
                          <AppLink
                            href={`/teacher/grader-configs/${run.configSnapshot.configId}/builds/${run.imageBuildId}`}
                            className={styles.backLink}
                          >
                            {run.imageTag}
                          </AppLink>
                        ) : (
                          run.imageTag
                        )}
                      </dd>
                    </>
                  )}
                  <dt>Grader file</dt>
                  <dd className={styles.mono}>{run.graderFileName ?? '–'}</dd>
                </dl>
              </section>
          <section className={styles.panel} aria-labelledby="files-title">
            <h2 id="files-title" className={styles.sectionTitle}>
              Files
            </h2>
            {run.submissionText !== null ? (
              <>
                <p className={styles.notice}>Submitted text</p>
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
          {run.configSnapshot && (
            <section className={styles.panel} aria-labelledby="config-title">
              <h2 id="config-title" className={styles.sectionTitle}>
                Grader config snapshot
              </h2>
              <dl className={styles.facts}>
                <dt>Config</dt>
                <dd>
                  {run.configSnapshot.configId !== null && canOpenConfig ? (
                    <AppLink href={`/teacher/grader-configs/${run.configSnapshot.configId}`} className={styles.backLink} >
                      {run.configSnapshot.name}
                    </AppLink>
                  ) : (
                    run.configSnapshot.name
                  )}
                  {run.configSnapshot.isSystemDefault && <span className={styles.staffTag}>app default</span>}
                </dd>
                <dt>Network</dt>
                <dd>{run.configSnapshot.networkAccess === 'NONE' ? 'No network access' : 'Full internet access'}</dd>
                <dt>Time limit</dt>
                <dd>
                  {run.configSnapshot.timeoutSeconds}s
                  {run.configSnapshot.requestedTimeoutSeconds > run.configSnapshot.timeoutSeconds &&
                    ` (capped from ${run.configSnapshot.requestedTimeoutSeconds}s by platform limit)`}
                </dd>
                <dt>Memory limit</dt>
                <dd>
                  {run.configSnapshot.memoryMb} MB
                  {run.configSnapshot.requestedMemoryMb > run.configSnapshot.memoryMb &&
                    ` (capped from ${run.configSnapshot.requestedMemoryMb} MB by platform limit)`}
                </dd>
                <dt>Activity log</dt>
                <dd>
                  {run.configSnapshot.recordActivity
                    ? run.configSnapshot.recordFileOpens
                      ? 'On, including files opened'
                      : 'On'
                    : 'Off'}
                </dd>
                {run.configSnapshot.allowDocker && (
                  <>
                    <dt>Docker</dt>
                    <dd>
                      Allowed
                      {run.configSnapshot.dockerImages
                        ? ` (images: ${run.configSnapshot.dockerImages.split('\n').join(', ')})`
                        : ''}
                    </dd>
                  </>
                )}
                <dt>Command</dt>
                <dd className={styles.mono}>
                  {run.configSnapshot.command} (from /workspace/{run.configSnapshot.workingDir === '.' ? '' : run.configSnapshot.workingDir})
                </dd>
                <dt>Folders</dt>
                <dd className={styles.mono}>
                  grader: {run.configSnapshot.graderDir} · student: {run.configSnapshot.studentDir}
                </dd>
                <dt>Files</dt>
                <dd className={styles.mono}>
                  in: {run.configSnapshot.inputFilePath} · out: {run.configSnapshot.outputFilePath}
                  {run.configSnapshot.reportFilePath ? ` · report: ${run.configSnapshot.reportFilePath}` : ''}
                </dd>
              </dl>
            </section>
          )}
          <section className={styles.panel} aria-labelledby="runs-title">
            <h2 id="runs-title" className={styles.sectionTitle}>
              Submission runs
            </h2>
            <ul className={styles.siblingList}>
              {run.submissionRuns.map((sibling) => (
                <li
                  key={sibling.id}
                  className={`${styles.siblingItem} ${sibling.id === run.id ? styles.siblingCurrent : ''}`}
                >
                  <RunStatusPill status={sibling.status} />
                  {sibling.id === run.id ? (
                    <span>Run {sibling.runNumber} (current)</span>
                  ) : (
                    <AppLink href={runHref(sibling.id)} className={`${styles.backLink} ${styles.noMargin}`}>
                      Run {sibling.runNumber}
                    </AppLink>
                  )}
                  <span className={`${styles.cellSub} ${styles.noMargin}`}>
                    {RUN_TRIGGER_LABELS[sibling.trigger]} · {formatDateTime(sibling.queuedAt)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}

function graderUnavailableReason(run: GradingRunDetailDto): string | null {
  if (run.graderFileAvailable) return null;
  if (!run.graderFileName) return 'Grader file not recorded.';
  return 'Original grader file was replaced and is unavailable.';
}
