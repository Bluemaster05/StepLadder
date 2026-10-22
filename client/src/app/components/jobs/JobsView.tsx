'use client';

import Link from 'next/link';
import { useNow } from '@/app/components/grading-status';
import { formatDateTime, formatRelativeTime } from '@/app/components/grading-runs/types';
import { JobStatusPill } from './JobStatusPill';
import { formatJobResult, formatUntil, scheduleLabel, type PlatformJobDto } from './types';
import styles from '@/app/components/grading-runs/grading-runs.module.css';
import jobStyles from './jobs.module.css';

export interface JobsViewProps {
  jobs: PlatformJobDto[];
  loading: boolean;
  /** Why loading, or starting a job, failed */
  error: string | null;
  /** The job a Run now is being sent for */
  startingKey: string | null;
  onRunNow: (key: string) => void;
  jobHref: (key: string) => string;
}

/** Every platform job, for platform admins: when it runs, how its last run went, Run now. */
export function JobsView({ jobs, loading, error, startingKey, onRunNow, jobHref }: JobsViewProps) {
  const now = useNow(true);

  return (
    <div className={styles.container}>
      <div className={styles.titleWrapper}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>Jobs</h1>
          <div className={styles.titleLine} aria-hidden="true" />
        </div>
        <p className={styles.subtitle}>
          Background work the server runs on a schedule, such as deleting old logs.
        </p>
      </div>

      {error && (
        <div className={`${styles.callout} ${styles.calloutWarning}`} role="alert">
          {error}
        </div>
      )}

      {loading && jobs.length === 0 ? (
        <div className={styles.loadingState}>Loading jobs...</div>
      ) : jobs.length === 0 ? (
        <div className={styles.emptyState}>No jobs.</div>
      ) : (
        <div className={styles.tableWrapper}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Job</th>
                <th scope="col">Schedule</th>
                <th scope="col">Last run</th>
                <th scope="col">Next run</th>
                <th scope="col">
                  <span className={jobStyles.visuallyHidden}>Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => {
                const result = formatJobResult(job.lastRun?.result ?? null);
                return (
                  <tr key={job.key}>
                    <td>
                      <Link href={jobHref(job.key)} className={styles.rowLink}>
                        <span className={styles.cellMain}>{job.name}</span>
                      </Link>
                      <span className={styles.cellSub}>{job.description}</span>
                    </td>
                    <td>
                      <span className={styles.cellMain}>
                        {job.enabled ? scheduleLabel(job.everyMinutes) : 'Off'}
                      </span>
                    </td>
                    <td>
                      {job.lastRun ? (
                        <>
                          <JobStatusPill status={job.lastRun.status} />
                          <span className={styles.cellSub} title={formatDateTime(job.lastRun.startedAt)}>
                            {formatRelativeTime(job.lastRun.startedAt, now)}
                            {result ? ` · ${result}` : ''}
                          </span>
                        </>
                      ) : (
                        <span className={styles.cellSub}>Never</span>
                      )}
                    </td>
                    <td>
                      {job.runningSince ? (
                        <span className={styles.cellMain}>Running now</span>
                      ) : job.enabled ? (
                        <>
                          <span className={styles.cellMain}>{formatUntil(job.nextRunAt, now)}</span>
                          <span className={styles.cellSub}>{formatDateTime(job.nextRunAt)}</span>
                        </>
                      ) : (
                        <span className={styles.cellSub}>Only when run by hand</span>
                      )}
                    </td>
                    <td className={jobStyles.actionCell}>
                      <button
                        type="button"
                        className={styles.button}
                        disabled={Boolean(job.runningSince) || startingKey === job.key}
                        onClick={() => onRunNow(job.key)}
                      >
                        {startingKey === job.key ? 'Starting...' : 'Run now'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
