'use client';

import { DetailPageSkeleton } from './DetailSkeletons';
import { useState } from 'react';
import { AppLink } from '@/app/components/app-link';
import { LoadError } from '@/app/components/load-error';
import type { SubmissionDetailDto } from '@/lib/api/grading-runs.api';
import { formatDuration, useNow } from '@/app/components/grading-status';
import { TIPS, TipText } from '@/app/components/tooltip';
import { RunStatusPill } from './RunStatusPill';
import { RunDownloads } from './RunDownloads';
import { useFrameThemeStyle } from './useFrameThemeStyle';
import { isFileSubmissionType } from '@/lib/submissionFiles';
import {
  RUN_STATUS_LABELS,
  RUN_TRIGGER_LABELS,
  formatDateTime,
  formatRelativeTime,
  formatScore,
  isRunActive,
  liveRunTimings,
  runLocationLabel,
} from './types';
import styles from './grading-runs.module.css';

export interface SubmissionDetailViewProps {
  submission: SubmissionDetailDto | null;
  loading: boolean;
  error: string | null;
  /** Loads it again; undefined when that would not help. */
  onRetry: (() => void) | undefined;
  backLinks: { href: string; label: string }[];
  runHref: (runId: number) => string;
  submissionHref: (submissionId: number) => string;
  gradingPageHref: string | null;
  canRerun: boolean;
  onRerun: () => void;
  isRerunning: boolean;
  submissionFileUrl: string | null;
  /** Opens the files inside the submitted zip. Left out when there are none to open. */
  onBrowseFiles?: () => void;
}

/** One submission: its result, what was submitted, every grading run, and the student's other attempts. */
export function SubmissionDetailView({
  submission,
  loading,
  error,
  onRetry,
  backLinks,
  runHref,
  submissionHref,
  gradingPageHref,
  canRerun,
  onRerun,
  isRerunning,
  submissionFileUrl,
  onBrowseFiles,
}: SubmissionDetailViewProps) {
  const ticking =
    submission !== null &&
    (isRunActive(submission.status) || submission.runs.some((run) => isRunActive(run.status)));
  const now = useNow(ticking);
  const frameStyle = useFrameThemeStyle();
  // UI-only: re-running a graded submission replaces its grade, so it asks first
  const [confirmingRerun, setConfirmingRerun] = useState(false);

  const header =
    backLinks.length > 0 ? (
      <div className={styles.downloadButtons}>
        {backLinks.map((link) => (
          <AppLink key={link.href} href={link.href} className={styles.backLink}>
            <span aria-hidden="true">←</span> {link.label}
          </AppLink>
        ))}
      </div>
    ) : null;

  if (!submission) {
    return (
      <div className={styles.container}>
        {header}
        {loading ? (
          <DetailPageSkeleton
            label="Loading submission..."
            main={[{ boxHeight: '108px' }, { boxHeight: '200px' }]}
            rail={[{ facts: 3 }, { boxHeight: '36px' }, { boxHeight: '64px' }]}
          />
        ) : (
          <LoadError message={error ?? 'This submission could not be found.'} onRetry={onRetry} />
        )}
      </div>
    );
  }

  const score = formatScore(submission.grade, submission.stepPoints);

  return (
    <div className={styles.container}>
      {header}

      <div className={styles.titleWrapper}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>Submission #{submission.id}</h1>
          <div className={styles.titleLine} aria-hidden="true" />
        </div>
        <p className={styles.subtitle}>{runLocationLabel(submission)}</p>
      </div>

      <div className={styles.detailHeader}>
        <RunStatusPill
          status={submission.status}
          queuePosition={submission.runs[0]?.queuePosition}
          queuedAt={submission.runs[0]?.queuedAt}
          nowMs={now}
        />
        <span>
          {submission.studentName
            ? `${submission.studentName} (${submission.studentEmail})`
            : submission.studentEmail}
          {submission.isStaffSubmission && (
            <TipText tip={TIPS.staffSubmission} className={styles.staffTag}>
              staff
            </TipText>
          )}
        </span>
        <span className={`${styles.notice} ${styles.noMargin}`}>
          Attempt {submission.attemptNumber} of {submission.attempts.length} · submitted{' '}
          {formatDateTime(submission.submittedAt)}
        </span>
        <div className={styles.detailActions}>
          {canRerun &&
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
                onClick={submission.status === 'GRADED' ? () => setConfirmingRerun(true) : onRerun}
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

      <div className={styles.detailLayout}>
        <div className={styles.detailMain}>
          <section className={styles.panel} aria-labelledby="runs-title">
            <h2 id="runs-title" className={styles.sectionTitle}>
              Grading runs
            </h2>
            {submission.runs.length === 0 ? (
              <p className={`${styles.notice} ${styles.noMargin}`}>
                {submission.isAutograded
                  ? 'This submission has not been run through the grader.'
                  : 'Manually graded step — no autograder runs.'}
              </p>
            ) : (
              <div className={styles.tableWrapper}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Run</th>
                      <th scope="col">Status</th>
                      <th scope="col">Queued</th>
                      <th scope="col">Wait</th>
                      <th scope="col">Grading time</th>
                      <th scope="col">Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {submission.runs.map((run) => {
                      const timings = liveRunTimings(run, now);
                      const runScore = formatScore(run.finalScore, run.stepPoints);
                      return (
                        <tr key={run.id}>
                          <td data-label="Run">
                            <AppLink href={runHref(run.id)} className={styles.rowLink} isRow>
                              <span className={styles.cellMain}>Run {run.runNumber}</span>
                            </AppLink>
                            <span className={styles.cellSub}>
                              #{run.id} · {RUN_TRIGGER_LABELS[run.trigger]}
                            </span>
                          </td>
                          <td data-label="Status">
                            <RunStatusPill
                              status={run.status}
                              queuePosition={run.queuePosition}
                              queuedAt={run.queuedAt}
                              nowMs={now}
                            />
                          </td>
                          <td data-label="Queued">
                            <span className={styles.cellMain}>{formatRelativeTime(run.queuedAt, now)}</span>
                            <span className={styles.cellSub}>{formatDateTime(run.queuedAt)}</span>
                          </td>
                          <td data-label="Wait">{formatDuration(timings.queueWaitMs)}</td>
                          <td data-label="Grading time">
                            {timings.durationMs === null ? '–' : formatDuration(timings.durationMs)}
                          </td>
                          <td data-label="Result">
                            {run.status === 'ERROR' ? (
                              <span className={styles.cellError}>{run.errorReason ?? 'Failed'}</span>
                            ) : runScore ? (
                              <span>{runScore}</span>
                            ) : (
                              <span className={styles.cellSub}>–</span>
                            )}
                            {run.graderChanged && <span className={styles.cellSub}>older grader</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          {submission.feedbackHtml && (
            <section className={styles.panel} aria-labelledby="feedback-title">
              <h2 id="feedback-title" className={styles.sectionTitle}>
                Student feedback
              </h2>
              {/* Feedback can come from a grader, so it's untrusted: an empty sandbox blocks scripts */}
              <iframe
                className={styles.feedbackFrame}
                sandbox=""
                srcDoc={`${frameStyle}${submission.feedbackHtml}`}
                title="Feedback preview"
              />
              <details>
                <summary className={styles.notice}>HTML source</summary>
                <pre className={styles.logPre}>{submission.feedbackHtml}</pre>
              </details>
            </section>
          )}
        </div>

        <aside className={styles.detailRail}>
          <section className={styles.panel} aria-labelledby="result-title">
            <h2 id="result-title" className={styles.sectionTitle}>
              Result
            </h2>
            <dl className={styles.facts}>
              <dt>Status</dt>
              <dd>{RUN_STATUS_LABELS[submission.status]}</dd>
              {submission.gradingError && (
                <>
                  <dt>Reason</dt>
                  <dd className={styles.errorText}>{submission.gradingError}</dd>
                </>
              )}
              <dt>Grade</dt>
              <dd>{score ?? '–'}</dd>
              <dt>Graded by</dt>
              <dd>
                {submission.gradedByName || submission.gradedByEmail
                  ? submission.gradedByName || submission.gradedByEmail
                  : submission.isAutograded
                    ? 'Autograder'
                    : '–'}
              </dd>
            </dl>
          </section>
          <section className={styles.panel} aria-labelledby="files-title">
            <h2 id="files-title" className={styles.sectionTitle}>
              Submitted
            </h2>
            {submission.submissionText !== null ? (
              <pre className={styles.logPre}>{submission.submissionText || '(empty)'}</pre>
            ) : isFileSubmissionType(submission.submissionType) ? (
              <>
                {onBrowseFiles && (
                  <div className={styles.downloadButtons}>
                    <button type="button" className={styles.button} onClick={onBrowseFiles}>
                      Browse files
                    </button>
                  </div>
                )}
                <RunDownloads
                  submissionUrl={submissionFileUrl}
                  graderUrl={null}
                  graderUnavailableReason={null}
                />
              </>
            ) : (
              <p className={`${styles.notice} ${styles.noMargin}`}>
                This step does not require file or text submission.
              </p>
            )}
          </section>
          <section className={styles.panel} aria-labelledby="attempts-title">
            <h2 id="attempts-title" className={styles.sectionTitle}>
              Attempts on this step
            </h2>
            <ul className={styles.siblingList}>
              {submission.attempts.map((attempt) => (
                <li
                  key={attempt.id}
                  className={`${styles.siblingItem} ${attempt.id === submission.id ? styles.siblingCurrent : ''}`}
                >
                  <RunStatusPill status={attempt.status} />
                  {attempt.id === submission.id ? (
                    <span>Attempt {attempt.attemptNumber} (current)</span>
                  ) : (
                    <AppLink href={submissionHref(attempt.id)} className={`${styles.backLink} ${styles.noMargin}`}>
                      Attempt {attempt.attemptNumber}
                    </AppLink>
                  )}
                  <span className={`${styles.cellSub} ${styles.noMargin}`}>
                    {formatScore(attempt.grade, submission.stepPoints) ?? 'No grade'} ·{' '}
                    {formatDateTime(attempt.submittedAt)}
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
