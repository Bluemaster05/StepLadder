'use client';

import { CounterSkeletons, PanelSkeleton } from '@/app/components/grading-runs/DetailSkeletons';
import { SkeletonRegion } from '@/app/components/skeleton';
import { useState } from 'react';
import { AppLink } from '@/app/components/app-link';
import runStyles from '@/app/components/grading-runs/grading-runs.module.css';
import { RUN_RANGE_LABELS, formatDateTime, formatRelativeTime } from '@/app/components/grading-runs/types';
import { FlaggedPill, StatusCodePill, formatRequestDuration } from '@/app/components/admin-logs';
import { InfoTip, Tooltip } from '@/app/components/tooltip';
import { EndpointLimitsModal } from './EndpointLimitsModal';
import { TimeChart } from './TimeChart';
import {
  DEFAULT_PERFORMANCE_FILTERS,
  MANY_QUERIES,
  PERFORMANCE_RANGE_OPTIONS,
  dbShare,
  endpointHint,
  formatAverage,
  formatCount,
  formatPercent,
  groupEndpoints,
  sortEndpoints,
  type EndpointKey,
  type EndpointLimitsDraft,
  type EndpointLimitsDto,
  type EndpointPerformanceDto,
  type EndpointSection,
  type EndpointSortKey,
  type PerformanceFilters,
  type RequestLogListItemDto,
  type RequestPerformanceDto,
  type ServerPerformanceDto,
} from './types';
import styles from './admin-performance.module.css';
import { LoadError } from '@/app/components/load-error';

export interface AdminPerformanceViewProps {
  filters: PerformanceFilters;
  onFiltersChange: (next: PerformanceFilters) => void;
  performance: RequestPerformanceDto | null;
  /** Null while one endpoint is shown. */
  endpoints: EndpointPerformanceDto[] | null;
  server: ServerPerformanceDto | null;
  slowest: RequestLogListItemDto[];
  loading: boolean;
  error: string | null;
  loadedAt: number | null;
  onRefresh: () => void;
  requestHref: (id: number) => string;
  /** False for platform viewers, who can't change limits or log settings */
  canManage: boolean;
  logSettingsHref: string;
  /** The log of flagged requests, for the same time range. */
  flaggedHref: string;
  /** Null while the limits dialog is closed. */
  limitsDraft: EndpointLimitsDraft | null;
  onEditLimits: () => void;
  onLimitsDraftChange: (next: EndpointLimitsDraft) => void;
  onSaveLimits: () => void;
  onCloseLimits: () => void;
  savingLimits: boolean;
  limitsMessage: string | null;
}

const duration = (ms: number | null) => (ms === null ? '–' : formatRequestDuration(ms));
const wholePercent = (value: number) => `${Math.round(value)}%`;

/** Limits an endpoint has of its own, e.g. "Slow from 5 s, flagged from 10 s". */
function ownLimitsText({ slowRequestMs, flagOverMs }: EndpointLimitsDto): string | null {
  const parts = [
    slowRequestMs !== null && `slow from ${formatRequestDuration(slowRequestMs)}`,
    flagOverMs !== null && `flagged from ${formatRequestDuration(flagOverMs)}`,
  ].filter((part) => part !== false);
  const text = parts.join(', ');
  return text === '' ? null : text.charAt(0).toUpperCase() + text.slice(1);
}

const COLUMNS: { key: EndpointSortKey; label: string; title?: string }[] = [
  { key: 'count', label: 'Requests' },
  { key: 'p50Ms', label: 'p50', title: 'Half of requests were at least this fast' },
  { key: 'p95Ms', label: 'p95', title: '95% of requests were at least this fast' },
  { key: 'p99Ms', label: 'p99', title: '99% of requests were at least this fast' },
  { key: 'maxMs', label: 'Slowest' },
  { key: 'dbShare', label: 'In database', title: 'Share of the time spent waiting on the database' },
  { key: 'avgQueries', label: 'Queries', title: 'Average database queries per request' },
  { key: 'errorCount', label: 'Failed', title: 'Requests that failed with a 5xx' },
  { key: 'totalMs', label: 'Total time', title: 'Cumulative time across all requests.' },
];

const explain = (key: EndpointSortKey) => COLUMNS.find((column) => column.key === key)?.title;

interface SummaryTile {
  label: string;
  value: string;
  /** Behind an info button; the endpoints table explains its columns the same way */
  info?: string;
}

function summaryTiles(
  { summary, limits }: RequestPerformanceDto,
  slowLabel: string,
  someHaveOwnLimit: boolean
): SummaryTile[] {
  return [
    { label: 'Requests', value: formatCount(summary.count) },
    { label: 'p50 (typical)', value: duration(summary.p50Ms), info: explain('p50Ms') },
    { label: 'p95', value: duration(summary.p95Ms), info: explain('p95Ms') },
    { label: 'p99', value: duration(summary.p99Ms), info: explain('p99Ms') },
    {
      label: `Slow (${slowLabel} or ${someHaveOwnLimit ? "the endpoint's limit" : 'more'})`,
      value: formatCount(summary.slowCount),
    },
    ...(summary.flaggedCount > 0 || limits?.flagOverMs
      ? [{ label: 'Flagged', value: formatCount(summary.flaggedCount) }]
      : []),
    { label: 'Failed (5xx)', value: formatCount(summary.errorCount) },
    { label: 'Time in database', value: formatPercent(dbShare(summary)) },
  ];
}

function NumberCells({ numbers }: { numbers: EndpointPerformanceDto | EndpointSection }) {
  return (
    <>
      <td data-label="Requests">{formatCount(numbers.count)}</td>
      <td data-label="p50">{duration(numbers.p50Ms)}</td>
      <td data-label="p95">{duration(numbers.p95Ms)}</td>
      <td data-label="p99">{duration(numbers.p99Ms)}</td>
      <td data-label="Slowest">{duration(numbers.maxMs)}</td>
      <td data-label="In database">{formatPercent(dbShare(numbers))}</td>
      <td data-label="Queries">{formatAverage(numbers.avgQueries)}</td>
      <td data-label="Failed">{formatCount(numbers.errorCount)}</td>
      <td data-label="Total time">{duration(numbers.totalMs)}</td>
    </>
  );
}

function EndpointRow({
  endpoint,
  slowRequestMs,
  onSelect,
}: {
  endpoint: EndpointPerformanceDto;
  slowRequestMs: number;
  onSelect: (endpoint: EndpointKey) => void;
}) {
  const { method, route } = endpoint;
  const hint = endpointHint(endpoint, slowRequestMs);
  const limits = ownLimitsText(endpoint.limits);
  return (
    // The button inside is for keyboards and screen readers; its clicks reach the row too
    <tr
      className={route === null ? undefined : styles.clickableRow}
      onClick={route === null ? undefined : () => onSelect({ method, route })}
    >
      <td data-label="Endpoint" className={styles.endpointCell}>
        {route === null ? (
          <span className={runStyles.cellMain}>{method} (unmatched routes)</span>
        ) : (
          <button
            type="button"
            className={`${styles.endpointButton} ${runStyles.rowLink}`}
          >
            <span className={`${runStyles.mono} ${styles.route}`}>
              {method} {route}
            </span>
          </button>
        )}
        {hint && <span className={runStyles.cellSub}>{hint}</span>}
        {limits && <span className={runStyles.cellSub}>{limits}</span>}
        {endpoint.flaggedCount > 0 && (
          <span className={`${runStyles.cellSub} ${styles.flagged}`}>{formatCount(endpoint.flaggedCount)} flagged</span>
        )}
      </td>
      <NumberCells numbers={endpoint} />
    </tr>
  );
}

function EndpointsSection({
  endpoints,
  slowRequestMs,
  onSelect,
}: {
  endpoints: EndpointPerformanceDto[];
  slowRequestMs: number;
  onSelect: (endpoint: EndpointKey) => void;
}) {
  const [sortKey, setSortKey] = useState<EndpointSortKey>('p99Ms');
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const sections = groupEndpoints(endpoints);
  const allOpen = sections.every((section) => open.has(section.name));

  const toggle = (name: string) => {
    const next = new Set(open);
    if (!next.delete(name)) next.add(name);
    setOpen(next);
  };

  return (
    <section className={runStyles.section} aria-labelledby="endpoints-title">
      <div className={styles.sectionHead}>
        <h2 id="endpoints-title" className={runStyles.sectionTitle}>
          Endpoints
        </h2>
        <button
          type="button"
          className={runStyles.button}
          onClick={() => setOpen(allOpen ? new Set() : new Set(sections.map((section) => section.name)))}
        >
          {allOpen ? 'Collapse all' : 'Expand all'}
        </button>
      </div>
      <p className={styles.sectionNote}>
        Section percentiles reflect the slowest endpoint in each group. Flagged if p95 exceeds the slow threshold or
        averages ≥{MANY_QUERIES} queries.
      </p>
      {/* Phones show cards, which have no column headers to sort by */}
      <label className={`${runStyles.field} ${styles.mobileSort}`}>
        Sort by
        <select
          className={runStyles.select}
          value={sortKey}
          onChange={(e) => setSortKey(COLUMNS.find((column) => column.key === e.target.value)?.key ?? sortKey)}
        >
          {COLUMNS.map((column) => (
            <option key={column.key} value={column.key}>
              {column.label}
            </option>
          ))}
        </select>
      </label>
      <div className={runStyles.tableWrapper}>
        <table className={`${runStyles.table} ${styles.cards}`}>
          <thead>
            <tr>
              <th scope="col">Endpoint</th>
              {COLUMNS.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={sortKey === column.key ? 'descending' : undefined}
                >
                  <Tooltip content={column.title} openOnTap>
                    <button
                      type="button"
                      className={`${styles.sortButton} ${sortKey === column.key ? styles.sorted : ''}`}
                      onClick={() => setSortKey(column.key)}
                    >
                      {column.label}
                      {sortKey === column.key && <span aria-hidden="true"> ↓</span>}
                    </button>
                  </Tooltip>
                </th>
              ))}
            </tr>
          </thead>
          {sortEndpoints(sections, sortKey).map((section) => {
            const isOpen = open.has(section.name);
            const worthALook = section.endpoints.filter((e) => endpointHint(e, slowRequestMs) !== null).length;
            return (
              <tbody key={section.name}>
                <tr className={`${styles.sectionRow} ${styles.clickableRow}`} onClick={() => toggle(section.name)}>
                  <td data-label="Section">
                    <button type="button" className={styles.sectionButton} aria-expanded={isOpen}>
                      <span className={`${styles.chevron} ${isOpen ? styles.chevronOpen : ''}`} aria-hidden="true">
                        ›
                      </span>
                      {section.name}
                    </button>
                    <span className={`${runStyles.cellSub} ${styles.sectionSub}`}>
                      {section.endpoints.length} endpoint{section.endpoints.length === 1 ? '' : 's'}
                      {worthALook > 0 && `, ${worthALook} high latency/queries`}
                      {section.flaggedCount > 0 && (
                        <span className={styles.flagged}>, {formatCount(section.flaggedCount)} flagged</span>
                      )}
                    </span>
                  </td>
                  <NumberCells numbers={section} />
                </tr>
                {isOpen &&
                  sortEndpoints(section.endpoints, sortKey).map((endpoint) => (
                    <EndpointRow
                      key={`${endpoint.method} ${endpoint.route}`}
                      endpoint={endpoint}
                      slowRequestMs={slowRequestMs}
                      onSelect={onSelect}
                    />
                  ))}
              </tbody>
            );
          })}
        </table>
      </div>
    </section>
  );
}

function SlowestTable({
  requests,
  now,
  requestHref,
}: {
  requests: RequestLogListItemDto[];
  now: number;
  requestHref: (id: number) => string;
}) {
  return (
    <div className={runStyles.tableWrapper}>
      <table className={`${runStyles.table} ${styles.cards}`}>
        <thead>
          <tr>
            <th scope="col">Request</th>
            <th scope="col">Duration</th>
            <th scope="col">In database</th>
            <th scope="col">Queries</th>
            <th scope="col">Status</th>
            <th scope="col">User</th>
            <th scope="col">When</th>
          </tr>
        </thead>
        <tbody>
          {requests.map((req) => (
            <tr key={req.id}>
              <td data-label="Request">
                <AppLink href={requestHref(req.id)} className={runStyles.rowLink} isRow>
                  <span className={`${runStyles.mono} ${styles.route}`}>
                    {req.method} {req.path}
                  </span>
                </AppLink>
              </td>
              <td data-label="Duration">
                <span className={runStyles.cellMain}>{duration(req.durationMs)}</span>
                <FlaggedPill overMs={req.flaggedOverMs} />
              </td>
              <td data-label="In database">{duration(req.dbMs)}</td>
              <td data-label="Queries">{req.queryCount ?? '–'}</td>
              <td data-label="Status">
                <StatusCodePill statusCode={req.statusCode} />
              </td>
              <td data-label="User" className={styles.wideCell}>{req.userEmail ?? 'Not signed in'}</td>
              <td data-label="When" className={styles.wideCell}>
                <span className={runStyles.cellMain}>{formatRelativeTime(req.createdAt, now)}</span>
                <span className={runStyles.cellSub}>{formatDateTime(req.createdAt)}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ServerCharts({ server }: { server: ServerPerformanceDto }) {
  const times = server.buckets.map((bucket) => bucket.at);
  const emptyText = 'Nothing measured yet. The API takes a reading every minute.';
  return (
    <div className={styles.charts}>
      <TimeChart
        size="small"
        title="CPU"
        description="The whole server, grading included"
        times={times}
        series={[{ key: 'cpu', label: 'CPU', tone: 'strong', values: server.buckets.map((b) => b.cpuPercent) }]}
        format={wholePercent}
        max={100}
        emptyText={emptyText}
      />
      <TimeChart
        size="small"
        title="Memory"
        times={times}
        series={[{ key: 'memory', label: 'Memory', tone: 'strong', values: server.buckets.map((b) => b.memoryPercent) }]}
        format={wholePercent}
        max={100}
        emptyText={emptyText}
      />
      <TimeChart
        size="small"
        title="Grading runs"
        description="Peak concurrent runs"
        times={times}
        series={[
          { key: 'running', label: 'Running', tone: 'strong', values: server.buckets.map((b) => b.gradingRunning) },
          { key: 'queued', label: 'Waiting', tone: 'light', values: server.buckets.map((b) => b.gradingQueued) },
        ]}
        format={formatAverage}
        minMax={2}
        emptyText={emptyText}
      />
      <TimeChart
        size="small"
        title="Database round trip"
        description="Health-check query latency"
        times={times}
        series={[{ key: 'db', label: 'Round trip', tone: 'strong', values: server.buckets.map((b) => b.dbPingMs) }]}
        format={formatRequestDuration}
        minMax={20}
        emptyText={emptyText}
      />
      <TimeChart
        size="small"
        title="API stalls"
        description="Event loop delay"
        times={times}
        series={[{ key: 'loop', label: 'Stall (p99)', tone: 'strong', values: server.buckets.map((b) => b.eventLoopDelayMs) }]}
        format={formatRequestDuration}
        minMax={50}
        emptyText={emptyText}
      />
    </div>
  );
}

/** How fast the API is, which endpoints are slow, and how busy the server was at the time. */
export function AdminPerformanceView({
  filters,
  onFiltersChange,
  performance,
  endpoints,
  server,
  slowest,
  loading,
  error,
  loadedAt,
  onRefresh,
  requestHref,
  canManage,
  logSettingsHref,
  flaggedHref,
  limitsDraft,
  onEditLimits,
  onLimitsDraftChange,
  onSaveLimits,
  onCloseLimits,
  savingLimits,
  limitsMessage,
}: AdminPerformanceViewProps) {
  const { endpoint } = filters;
  const set = (patch: Partial<PerformanceFilters>) => onFiltersChange({ ...filters, ...patch });
  const slowLabel = performance
    ? formatRequestDuration(performance.limits?.slowRequestMs ?? performance.slowRequestMs)
    : '';
  const someHaveOwnLimit = endpoints?.some((e) => e.limits.slowRequestMs !== null) ?? false;
  const ownLimits = performance?.limits ? ownLimitsText(performance.limits) : null;

  return (
    <div className={runStyles.container}>
      <div className={runStyles.titleWrapper}>
        <div className={runStyles.titleRow}>
          <h1 className={runStyles.title}>Performance</h1>
        </div>
      </div>

      {server && !server.redisReachable && (
        <div className={`${runStyles.callout} ${runStyles.calloutWarning}`} role="alert">
          Redis is unreachable. Grading, playground runs, and emails are paused until it reconnects.
        </div>
      )}

      <div className={runStyles.filters}>
        <label className={runStyles.field}>
          Time
          <select
            className={runStyles.select}
            value={filters.range}
            onChange={(e) =>
              set({
                range:
                  PERFORMANCE_RANGE_OPTIONS.find((r) => r === e.target.value) ??
                  DEFAULT_PERFORMANCE_FILTERS.range,
              })
            }
          >
            {PERFORMANCE_RANGE_OPTIONS.map((r) => (
              <option key={r} value={r}>
                {RUN_RANGE_LABELS[r]}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className={runStyles.button} onClick={onRefresh} disabled={loading}>
          Refresh
        </button>
      </div>

      {endpoint && (
        <div className={styles.endpointChip}>
          <span>
            Showing only{' '}
            <span className={`${runStyles.mono} ${styles.route}`}>
              {endpoint.method} {endpoint.route}
            </span>
            {ownLimits && <span className={runStyles.cellSub}>{ownLimits}</span>}
          </span>
          <span className={styles.endpointActions}>
            {canManage && (
              <button type="button" className={runStyles.button} onClick={onEditLimits} disabled={loading}>
                Set limits
              </button>
            )}
            <button type="button" className={runStyles.button} onClick={() => set({ endpoint: null })}>
              Show all endpoints
            </button>
          </span>
        </div>
      )}

      {endpoint && performance && limitsDraft && (
        <EndpointLimitsModal
          endpoint={endpoint}
          defaultSlowRequestMs={performance.slowRequestMs}
          draft={limitsDraft}
          onDraftChange={onLimitsDraftChange}
          onSave={onSaveLimits}
          onClose={onCloseLimits}
          saving={savingLimits}
          message={limitsMessage}
        />
      )}

      {!performance ? (
        loading ? (
          <SkeletonRegion label="Loading...">
            <CounterSkeletons count={7} />
            <div className={runStyles.section}>
              <PanelSkeleton boxHeight="240px" />
            </div>
            <div className={runStyles.section}>
              <PanelSkeleton facts={8} />
            </div>
          </SkeletonRegion>
        ) : (
          error && <LoadError message={error} onRetry={onRefresh} />
        )
      ) : (
        <div className={loading ? styles.stale : undefined} aria-busy={loading}>
          <div className={runStyles.counters}>
            {summaryTiles(performance, slowLabel, someHaveOwnLimit).map((tile) => (
              <div key={tile.label} className={runStyles.counter}>
                <span className={runStyles.counterValue}>{tile.value}</span>
                <span className={runStyles.counterLabel}>
                  {tile.label}
                  {tile.info && (
                    <>
                      {' '}
                      <InfoTip label={tile.label}>{tile.info}</InfoTip>
                    </>
                  )}
                </span>
              </div>
            ))}
          </div>

          <section className={runStyles.section}>
            <TimeChart
              title="Response time"
              times={performance.buckets.map((b) => b.at)}
              series={[
                { key: 'p50', label: 'p50', tone: 'light', values: performance.buckets.map((b) => b.p50Ms) },
                { key: 'p95', label: 'p95', tone: 'medium', values: performance.buckets.map((b) => b.p95Ms) },
                { key: 'p99', label: 'p99', tone: 'strong', values: performance.buckets.map((b) => b.p99Ms) },
              ]}
              format={formatRequestDuration}
              minMax={100}
              emptyText="No requests in this time range."
            />
          </section>

          {endpoints && endpoints.length > 0 && (
            <EndpointsSection
              endpoints={endpoints}
              slowRequestMs={performance.slowRequestMs}
              onSelect={(next) => set({ endpoint: next })}
            />
          )}

          <section className={runStyles.section} aria-labelledby="slowest-title">
            <h2 id="slowest-title" className={runStyles.sectionTitle}>
              Slowest requests
            </h2>
            <p className={styles.sectionNote}>
              Showing requests ≥ {slowLabel}.
              {!endpoint && (
                <>
                  {' '}
                  {canManage && (
                    <AppLink href={logSettingsHref} className={runStyles.rowLink} isRow>
                      Log settings
                    </AppLink>
                  )}
                  {performance.summary.flaggedCount > 0 && (
                    <>
                      {canManage && ' · '}
                      <AppLink href={flaggedHref} className={runStyles.rowLink} isRow>
                        View flagged requests
                      </AppLink>
                    </>
                  )}
                </>
              )}
            </p>
            {slowest.length === 0 ? (
              <div className={runStyles.emptyState}>No slow requests were recorded in this time range.</div>
            ) : (
              <SlowestTable requests={slowest} now={loadedAt ?? 0} requestHref={requestHref} />
            )}
          </section>

          {server && (
            <section className={runStyles.section} aria-labelledby="server-title">
              <h2 id="server-title" className={runStyles.sectionTitle}>
                Server
              </h2>
              <ServerCharts server={server} />
            </section>
          )}
        </div>
      )}
    </div>
  );
}
