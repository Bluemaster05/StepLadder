'use client';

import { DetailPageSkeleton } from '@/app/components/grading-runs/DetailSkeletons';
import { AppLink } from '@/app/components/app-link';
import { LoadError } from '@/app/components/load-error';
import runStyles from '@/app/components/grading-runs/grading-runs.module.css';
import { RunLogViewer } from '@/app/components/grading-runs/RunLogViewer';
import { formatDateTime } from '@/app/components/grading-runs/types';
import { FlaggedPill, LogLevelPill, StatusCodePill } from './LogPills';
import {
  LOG_SOURCE_LABELS,
  formatBody,
  formatJson,
  formatRequestDuration,
  rolesLabel,
  type RequestLogDetailDto,
} from './types';
import styles from './admin-logs.module.css';

export interface RequestLogDetailViewProps {
  request: RequestLogDetailDto | null;
  loading: boolean;
  error: string | null;
  /** Loads it again; undefined when that would not help. */
  onRetry: (() => void) | undefined;
  backHref: string;
  /** Null when the user can't open grading runs */
  gradingRunHref: ((runId: number) => string) | null;
  /** The logs page, showing every log of one request */
  allLogsHref: (requestId: string) => string;
}

export function RequestLogDetailView({
  request,
  loading,
  error,
  onRetry,
  backHref,
  gradingRunHref,
  allLogsHref,
}: RequestLogDetailViewProps) {
  return (
    <div className={runStyles.container}>
      <AppLink href={backHref} className={runStyles.backLink}>
        <span aria-hidden="true">←</span> Logs
      </AppLink>

      {error && (
        <LoadError message={error} onRetry={onRetry} />
      )}
      {loading && !request && (
        <DetailPageSkeleton
          label="Loading request..."
          hasSubtitle={false}
          hasAction={false}
          main={[{ boxHeight: '108px' }, { boxHeight: '84px' }]}
          rail={[{ facts: 5 }, { facts: 4 }]}
        />
      )}

      {request && (
        <>
          <div className={runStyles.titleWrapper}>
            <div className={runStyles.titleRow}>
              <h1 className={`${runStyles.title} ${styles.monoTitle}`}>
                {request.method} {request.path}
              </h1>
              <div className={runStyles.titleLine} aria-hidden="true" />
            </div>
          </div>

          <div className={runStyles.detailHeader}>
            <StatusCodePill statusCode={request.statusCode} />
            <FlaggedPill overMs={request.flaggedOverMs} />
            <span>{request.userEmail ?? 'Not signed in'}</span>
            <span className={`${runStyles.notice} ${runStyles.noMargin}`}>
              {formatDateTime(request.createdAt)} · {formatRequestDuration(request.durationMs)}
            </span>
          </div>

          <div className={runStyles.detailLayout}>
            <div className={runStyles.detailMain}>
              <section className={runStyles.panel} aria-labelledby="request-data-title">
                <h2 id="request-data-title" className={runStyles.sectionTitle}>
                  Request and response
                </h2>
                <RunLogViewer
                  initialKey={request.responseBody ? 'response' : 'request'}
                  tabs={[
                    {
                      key: 'request',
                      label: 'Request body',
                      content: formatBody(request.requestBody),
                      emptyText: 'No request body.',
                    },
                    {
                      key: 'response',
                      label: 'Response body',
                      content: formatBody(request.responseBody),
                      emptyText: 'No response body.',
                    },
                    {
                      key: 'headers',
                      label: 'Headers',
                      content: formatJson(request.requestHeaders),
                      emptyText: 'No headers were recorded.',
                    },
                    {
                      key: 'query',
                      label: 'Query',
                      content: formatJson(request.query),
                      emptyText: 'No query parameters.',
                    },
                  ]}
                />
                <p className={runStyles.notice}>
                  Sensitive fields are redacted before saving; bodies are truncated at 16 KB.
                </p>
              </section>

              {request.slowestQueries && request.slowestQueries.length > 0 && (
                <section className={runStyles.panel} aria-labelledby="request-queries-title">
                  <h2 id="request-queries-title" className={runStyles.sectionTitle}>
                    Slowest database queries
                  </h2>
                  <div className={runStyles.tableWrapper}>
                    <table className={runStyles.table}>
                      <thead>
                        <tr>
                          <th scope="col">Query</th>
                          <th scope="col">Times run</th>
                          <th scope="col">Total</th>
                          <th scope="col">Slowest</th>
                        </tr>
                      </thead>
                      <tbody>
                        {request.slowestQueries.map((query) => (
                          <tr key={query.sql}>
                            <td data-label="Query">
                              <code className={`${runStyles.mono} ${styles.logMessage}`}>{query.sql}</code>
                            </td>
                            <td data-label="Times run">{query.count}</td>
                            <td data-label="Total">{formatRequestDuration(query.totalMs)}</td>
                            <td data-label="Slowest">{formatRequestDuration(query.maxMs)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className={runStyles.notice}>
                    Query parameters omitted. Durations include connection pool wait time.
                  </p>
                </section>
              )}

              <section className={runStyles.panel} aria-labelledby="request-logs-title">
                <h2 id="request-logs-title" className={runStyles.sectionTitle}>
                  Errors and warnings from this request
                </h2>
                {request.logs.length === 0 ? (
                  <div className={runStyles.emptyState}>No errors or warnings logged.</div>
                ) : (
                  <>
                    {request.totalLogs > request.logs.length && (
                      <p className={runStyles.notice}>
                        Showing the first {request.logs.length} of {request.totalLogs}.{' '}
                        <AppLink href={allLogsHref(request.requestId)}>See them all in the logs</AppLink>
                      </p>
                    )}
                    <div className={styles.timeline}>
                      {request.logs.map((log) => (
                        <article key={log.id} className={styles.timelineItem}>
                          <div className={styles.timelineHeader}>
                            <LogLevelPill level={log.level} />
                            <span>{LOG_SOURCE_LABELS[log.source]}</span>
                            {log.context && <span className={runStyles.mono}>{log.context}</span>}
                            <span className={runStyles.cellSub}>{formatDateTime(log.createdAt)}</span>
                            {log.gradingRunId !== null &&
                              (gradingRunHref ? (
                                <AppLink href={gradingRunHref(log.gradingRunId)} className={runStyles.backLink}>
                                  Grading run #{log.gradingRunId}
                                </AppLink>
                              ) : (
                                <span className={runStyles.cellSub}>Grading run #{log.gradingRunId}</span>
                              ))}
                          </div>
                          <div className={styles.logMessage}>{log.message}</div>
                          {log.stack && (
                            <details className={styles.stack}>
                              <summary>Stack trace</summary>
                              <pre className={runStyles.logPre}>{log.stack}</pre>
                            </details>
                          )}
                        </article>
                      ))}
                    </div>
                  </>
                )}
              </section>
            </div>

            <aside className={runStyles.detailRail}>
              <section className={runStyles.panel} aria-labelledby="request-who-title">
                <h2 id="request-who-title" className={runStyles.sectionTitle}>
                  Request
                </h2>
                <dl className={runStyles.facts}>
                  <dt>Route</dt>
                  <dd className={runStyles.mono}>{request.route ?? 'No route matched'}</dd>
                  <dt>User</dt>
                  <dd>
                    {request.userEmail
                      ? `${request.userEmail} (${rolesLabel(request.userRoles) ?? 'unknown role'}, user ${request.userId ?? 'since deleted'})`
                      : 'Not signed in'}
                  </dd>
                  <dt>IP address</dt>
                  <dd className={runStyles.mono}>{request.ip ?? '–'}</dd>
                  <dt>Browser</dt>
                  <dd>{request.userAgent ?? '–'}</dd>
                  <dt>Request ID</dt>
                  <dd className={runStyles.mono}>{request.requestId}</dd>
                </dl>
              </section>

              <section className={runStyles.panel} aria-labelledby="request-result-title">
                <h2 id="request-result-title" className={runStyles.sectionTitle}>
                  Result
                </h2>
                <dl className={runStyles.facts}>
                  <dt>Status</dt>
                  <dd>{request.statusCode}</dd>
                  <dt>Duration</dt>
                  <dd>{formatRequestDuration(request.durationMs)}</dd>
                  {request.dbMs !== null && (
                    <>
                      <dt>In database</dt>
                      <dd>
                        {formatRequestDuration(request.dbMs)} ({request.queryCount}{' '}
                        {request.queryCount === 1 ? 'query' : 'queries'})
                      </dd>
                      <dt>Everything else</dt>
                      <dd>{formatRequestDuration(Math.max(0, request.durationMs - request.dbMs))}</dd>
                    </>
                  )}
                  {request.errorMessage && (
                    <>
                      <dt>Failed with</dt>
                      <dd className={runStyles.errorText}>
                        {request.errorName}: {request.errorMessage}
                      </dd>
                    </>
                  )}
                  <dt>Logged</dt>
                  <dd>
                    {request.errorCount} error{request.errorCount === 1 ? '' : 's'}, {request.warnCount}{' '}
                    warning{request.warnCount === 1 ? '' : 's'}
                  </dd>
                </dl>
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
