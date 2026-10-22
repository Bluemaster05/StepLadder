'use client';

import { Fragment, useState } from 'react';
import Link from 'next/link';
import { formatDuration, useNow } from '@/app/components/grading-status';
import { formatDateTime, formatRelativeTime } from '@/app/components/grading-runs/types';
import { JobStatusPill } from './JobStatusPill';
import {
  SCHEDULE_PRESETS,
  errorSummary,
  formatJobResult,
  formatUntil,
  runTriggerLabel,
  scheduleLabel,
  type JobRelatedLink,
  type JobRunDto,
  type PlatformJobDto,
} from './types';
import styles from '@/app/components/grading-runs/grading-runs.module.css';
import userStyles from '@/app/components/users/users.module.css';
import jobStyles from './jobs.module.css';

export interface JobDetailViewProps {
  job: PlatformJobDto | null;
  loading: boolean;
  /** Why loading the job, or the last refresh of it, failed */
  error: string | null;
  /** Why the last Run now or schedule change failed */
  actionError: string | null;
  /** The current page of runs, newest first */
  runs: JobRunDto[];
  runsLoading: boolean;
  /** 1-based */
  page: number;
  totalPages: number;
  onPreviousPage: () => void;
  onNextPage: () => void;
  starting: boolean;
  onRunNow: () => void;
  saving: boolean;
  onEnabledChange: (enabled: boolean) => void;
  onScheduleChange: (everyMinutes: number) => void;
  /** Where to change a setting the job uses, if it has one */
  relatedLink: JobRelatedLink | null;
  backHref: string;
}

function runDuration(run: JobRunDto, nowMs: number): string {
  const end = run.finishedAt ? new Date(run.finishedAt).getTime() : nowMs;
  return formatDuration(Math.max(0, end - new Date(run.startedAt).getTime()));
}

/** One platform job: its schedule, Run now, and every run it has made. */
export function JobDetailView({
  job,
  loading,
  error,
  actionError,
  runs,
  runsLoading,
  page,
  totalPages,
  onPreviousPage,
  onNextPage,
  starting,
  onRunNow,
  saving,
  onEnabledChange,
  onScheduleChange,
  relatedLink,
  backHref,
}: JobDetailViewProps) {
  const now = useNow(true);
  // The run whose full error is showing
  const [openRunId, setOpenRunId] = useState<number | null>(null);

  const backLink = (
    <Link href={backHref} className={styles.backLink}>
      ← All jobs
    </Link>
  );

  if (!job) {
    return (
      <div className={styles.container}>
        {backLink}
        {loading ? (
          <div className={styles.loadingState}>Loading job...</div>
        ) : (
          <div className={`${styles.callout} ${styles.calloutWarning}`} role="alert">
            {error ?? 'This job could not be found.'}
          </div>
        )}
      </div>
    );
  }

  const running = Boolean(job.runningSince);
  const lastResult = formatJobResult(job.lastRun?.result ?? null);
  const isPreset = SCHEDULE_PRESETS.some((p) => p.everyMinutes === job.everyMinutes);

  return (
    <div className={styles.container}>
      {backLink}

      <div className={styles.titleWrapper}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>{job.name}</h1>
          <div className={styles.titleLine} aria-hidden="true" />
        </div>
        <p className={styles.subtitle}>{job.description}</p>
      </div>

      <div className={styles.detailHeader}>
        {running ? (
          <JobStatusPill status="RUNNING" />
        ) : job.lastRun ? (
          <JobStatusPill status={job.lastRun.status} />
        ) : null}
        <span className={`${styles.notice} ${styles.noMargin}`}>
          {running && job.runningSince
            ? `Running for ${formatDuration(now - new Date(job.runningSince).getTime())}`
            : job.enabled
              ? `${scheduleLabel(job.everyMinutes)} · next run ${formatUntil(job.nextRunAt, now)}`
              : 'Schedule off · runs only when started here'}
        </span>
        <div className={styles.detailActions}>
          <button
            type="button"
            className={`${styles.button} ${styles.buttonPrimary}`}
            disabled={running || starting}
            onClick={onRunNow}
          >
            {starting ? 'Starting...' : running ? 'Running...' : 'Run now'}
          </button>
        </div>
      </div>

      {error && (
        <div className={`${styles.callout} ${styles.calloutWarning}`} role="alert">
          Couldn&apos;t refresh this job: {error}
        </div>
      )}
      {actionError && (
        <div className={`${styles.callout} ${styles.calloutWarning}`} role="alert">
          {actionError}
        </div>
      )}
      {relatedLink && (
        <div className={styles.callout}>
          <Link href={relatedLink.href}>{relatedLink.label}</Link>
        </div>
      )}

      <div className={styles.grid}>
        <section className={styles.panel} aria-labelledby="schedule-title">
          <h2 id="schedule-title" className={styles.sectionTitle}>
            Schedule
          </h2>
          <div className={jobStyles.scheduleFields}>
            <label className={styles.checkboxField}>
              <input
                type="checkbox"
                checked={job.enabled}
                disabled={saving}
                onChange={(e) => onEnabledChange(e.target.checked)}
              />
              Run on a schedule
            </label>
            <label className={styles.field}>
              How often
              <select
                className={styles.select}
                value={job.everyMinutes}
                disabled={saving || !job.enabled}
                onChange={(e) => onScheduleChange(Number(e.target.value))}
              >
                {!isPreset && (
                  <option value={job.everyMinutes}>{scheduleLabel(job.everyMinutes)}</option>
                )}
                {SCHEDULE_PRESETS.map((preset) => (
                  <option key={preset.everyMinutes} value={preset.everyMinutes}>
                    {preset.label}
                    {preset.everyMinutes === job.defaultEveryMinutes ? ' (default)' : ''}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <dl className={styles.facts}>
            <dt>Next run</dt>
            <dd>
              {running
                ? 'After this run finishes'
                : job.enabled
                  ? `${formatDateTime(job.nextRunAt)} (${formatUntil(job.nextRunAt, now)})`
                  : 'Not scheduled'}
            </dd>
          </dl>
        </section>

        <section className={styles.panel} aria-labelledby="last-run-title">
          <h2 id="last-run-title" className={styles.sectionTitle}>
            Last run
          </h2>
          {job.lastRun ? (
            <dl className={styles.facts}>
              <dt>Started</dt>
              <dd>
                {formatDateTime(job.lastRun.startedAt)} · {runTriggerLabel(job.lastRun)}
              </dd>
              <dt>Took</dt>
              <dd>{runDuration(job.lastRun, now)}</dd>
              <dt>Result</dt>
              <dd>
                {job.lastRun.status === 'FAILED' ? (
                  <span className={styles.cellError}>{errorSummary(job.lastRun.error)}</span>
                ) : (
                  (lastResult ?? '–')
                )}
              </dd>
            </dl>
          ) : (
            <p className={`${styles.notice} ${styles.noMargin}`}>It hasn&apos;t run yet.</p>
          )}
        </section>
      </div>

      <section className={styles.section} aria-labelledby="runs-title">
        <h2 id="runs-title" className={styles.sectionTitle}>
          Runs
        </h2>
        {runsLoading && runs.length === 0 ? (
          <div className={styles.loadingState}>Loading runs...</div>
        ) : runs.length === 0 ? (
          <div className={styles.emptyState}>No runs yet.</div>
        ) : (
          <div className={styles.tableWrapper}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Run</th>
                  <th scope="col">Status</th>
                  <th scope="col">Started</th>
                  <th scope="col">Took</th>
                  <th scope="col">Result</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((run) => {
                  const result = formatJobResult(run.result);
                  const isOpen = openRunId === run.id;
                  return (
                    <Fragment key={run.id}>
                      <tr>
                        <td>
                          <span className={styles.cellMain}>#{run.id}</span>
                          <span className={styles.cellSub}>{runTriggerLabel(run)}</span>
                        </td>
                        <td>
                          <JobStatusPill status={run.status} />
                        </td>
                        <td>
                          <span className={styles.cellMain}>
                            {formatRelativeTime(run.startedAt, now)}
                          </span>
                          <span className={styles.cellSub}>{formatDateTime(run.startedAt)}</span>
                        </td>
                        <td>{runDuration(run, now)}</td>
                        <td>
                          {run.error ? (
                            <>
                              <span className={styles.cellError}>{errorSummary(run.error)}</span>
                              <button
                                type="button"
                                className={jobStyles.linkButton}
                                aria-expanded={isOpen}
                                onClick={() => setOpenRunId(isOpen ? null : run.id)}
                              >
                                {isOpen ? 'Hide details' : 'Show details'}
                              </button>
                            </>
                          ) : (
                            (result ?? '–')
                          )}
                        </td>
                      </tr>
                      {isOpen && run.error && (
                        <tr>
                          <td colSpan={5}>
                            <pre className={styles.logPre}>{run.error}</pre>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <nav className={userStyles.pager} aria-label="Run pages">
            <button
              type="button"
              className={styles.button}
              disabled={page <= 1 || runsLoading}
              onClick={onPreviousPage}
            >
              Previous
            </button>
            <span className={userStyles.pagerStatus}>
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              className={styles.button}
              disabled={page >= totalPages || runsLoading}
              onClick={onNextPage}
            >
              Next
            </button>
          </nav>
        )}
      </section>
    </div>
  );
}
