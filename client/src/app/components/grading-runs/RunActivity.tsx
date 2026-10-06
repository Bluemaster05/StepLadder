'use client';

import {
  ACTIVITY_STATUS_LABELS,
  formatActivityEntry,
  formatBytes,
  type ActivityStatus,
  type ActivitySummaryDto,
} from './types';
import styles from './grading-runs.module.css';

export interface RunActivityProps {
  status: ActivityStatus;
  summary: ActivitySummaryDto | null;
  /** Gzipped size of the saved log. */
  bytes: number | null;
  /** Download link for the raw log, when it was saved. */
  fileUrl: string | null;
}

/** Lists this short start open; longer ones stay collapsed. */
const OPEN_UP_TO = 10;

function ActivityList({ title, lines }: { title: string; lines: string[] }) {
  if (lines.length === 0) return null;
  return (
    <details open={lines.length <= OPEN_UP_TO}>
      <summary className={styles.notice}>
        {title} ({lines.length})
      </summary>
      <pre className={styles.logPre}>{lines.join('\n')}</pre>
    </details>
  );
}

/** What the grader did during the run, from the opt-in activity log. */
export function RunActivity({ status, summary, bytes, fileUrl }: RunActivityProps) {
  return (
    <div className={styles.panel}>
      {summary && summary.graderFilesChanged.length > 0 && (
        <div className={`${styles.callout} ${styles.calloutWarning}`} role="alert">
          Changed files in the grader&apos;s folder:{' '}
          <span className={styles.mono}>{summary.graderFilesChanged.join(', ')}</span>
        </div>
      )}
      <dl className={styles.facts}>
        <dt>Status</dt>
        <dd className={status === 'LOST' || status === 'FAILED' ? styles.errorText : undefined}>
          {ACTIVITY_STATUS_LABELS[status]}
        </dd>
        {summary && (
          <>
            <dt>Recorded</dt>
            <dd>
              {summary.totalEvents} events · {summary.processesStarted} processes started
            </dd>
          </>
        )}
        {fileUrl && (
          <>
            <dt>Raw log</dt>
            <dd>
              <a className={styles.button} href={fileUrl} download>
                Download raw log ({bytes !== null ? `${formatBytes(bytes)}, ` : ''}.gz)
              </a>
            </dd>
          </>
        )}
      </dl>
      {summary && (
        <>
          <ActivityList title="Programs run" lines={summary.programs.map(formatActivityEntry)} />
          <ActivityList title="Network" lines={summary.network.map(formatActivityEntry)} />
          <ActivityList
            title="Files deleted, renamed or linked"
            lines={summary.fileOperations.map(formatActivityEntry)}
          />
          <ActivityList
            title="Permission changes"
            lines={summary.permissionChanges.map(formatActivityEntry)}
          />
          <ActivityList
            title="Security-related calls"
            lines={summary.securityCalls.map(formatActivityEntry)}
          />
          <ActivityList title="Files opened" lines={summary.fileOpens.map(formatActivityEntry)} />
          <ActivityList
            title="Workspace changes"
            lines={summary.workspaceChanges.map(
              (c) => `${c.change.padEnd(8)} ${c.path}${c.type === 'file' ? '' : ` (${c.type})`}`
            )}
          />
          {summary.incomplete && (
            <p className={styles.notice}>
              Some lists were cut short. The raw log may have more detail about the calls, but
              file changes come from before/after snapshots and aren&apos;t in it.
            </p>
          )}
        </>
      )}
      <p className={styles.notice}>
        When grader code loads student code they run as one process, so the log can&apos;t tell
        which one did something.
      </p>
    </div>
  );
}
