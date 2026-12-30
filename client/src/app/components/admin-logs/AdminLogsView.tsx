'use client';

import { LoadingText, Skeleton, SkeletonTableRows, type SkeletonCell } from '@/app/components/skeleton';
import { Fragment, useEffect, useState } from 'react';
import { AppLink } from '@/app/components/app-link';
import runStyles from '@/app/components/grading-runs/grading-runs.module.css';
import {
  RUN_RANGE_LABELS,
  RUN_RANGE_OPTIONS,
  formatDateTime,
  formatRelativeTime,
  type RunTimeRange,
} from '@/app/components/grading-runs/types';
import { FlaggedPill, LogLevelPill, StatusCodePill } from './LogPills';
import {
  DEFAULT_LOG_FILTERS,
  LOG_LEVEL_LABELS,
  LOG_LEVEL_OPTIONS,
  LOG_SOURCE_LABELS,
  LOG_SOURCE_OPTIONS,
  METHOD_OPTIONS,
  STATUS_CLASS_OPTIONS,
  formatRequestDuration,
  rolesLabel,
  shortRequestId,
  type AdminLogsFilters,
  type AppLogListItemDto,
  type ExpandedLog,
  type LoggingSettingsDraft,
  type LoggingSettingsDto,
  type LogsTab,
  type RequestLogListItemDto,
} from './types';
import { LoggingSettingsModal } from './LoggingSettingsModal';
import styles from './admin-logs.module.css';
import { LoadError } from '@/app/components/load-error';

const SEARCH_DEBOUNCE_MS = 400;

export interface AdminLogsViewProps {
  filters: AdminLogsFilters;
  onFiltersChange: (next: AdminLogsFilters) => void;
  requests: RequestLogListItemDto[];
  logs: AppLogListItemDto[];
  loading: boolean;
  error: string | null;
  /** Loads it again; undefined when that would not help. */
  onRetry: (() => void) | undefined;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  onRefresh: () => void;
  /** New rows are added at the top every few seconds. */
  live: boolean;
  onLiveChange: (live: boolean) => void;
  lastUpdatedAt: number | null;
  requestHref: (id: number) => string;
  /** Null when the user can't open grading runs */
  gradingRunHref: ((runId: number) => string) | null;
  expandedLog: ExpandedLog | null;
  onToggleLog: (id: number) => void;
  /** False for platform viewers, who can't change the log settings */
  canManage: boolean;
  settings: LoggingSettingsDto | null;
  settingsOpen: boolean;
  onOpenSettings: () => void;
  onCloseSettings: () => void;
  settingsDraft: LoggingSettingsDraft | null;
  onSettingsDraftChange: (next: LoggingSettingsDraft) => void;
  onSaveSettings: () => void;
  savingSettings: boolean;
  settingsMessage: string | null;
}

/** A text filter that only updates the URL once typing pauses. */
function useDebouncedText(value: string, onCommit: (text: string) => void) {
  const [draft, setDraft] = useState(value);
  // Follow outside changes, e.g. "Clear filters"
  const [committed, setCommitted] = useState(value);
  if (value !== committed) {
    setCommitted(value);
    setDraft(value);
  }
  useEffect(() => {
    if (draft === value) return;
    const id = setTimeout(() => onCommit(draft), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [draft, value, onCommit]);
  return [draft, setDraft] as const;
}

function RequestFilters({
  filters,
  set,
}: {
  filters: AdminLogsFilters;
  set: (patch: Partial<AdminLogsFilters>) => void;
}) {
  const [pathDraft, setPathDraft] = useDebouncedText(filters.path, (path) => set({ path }));
  const [userDraft, setUserDraft] = useDebouncedText(filters.user, (user) => set({ user }));

  return (
    <>
      <label className={runStyles.field}>
        Status
        <select
          className={runStyles.select}
          value={filters.status ?? ''}
          onChange={(e) =>
            set({ status: STATUS_CLASS_OPTIONS.find((s) => s === e.target.value) ?? null })
          }
        >
          <option value="">Any status</option>
          {STATUS_CLASS_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>
      <label className={runStyles.field}>
        Method
        <select
          className={runStyles.select}
          value={filters.method ?? ''}
          onChange={(e) => set({ method: METHOD_OPTIONS.find((m) => m === e.target.value) ?? null })}
        >
          <option value="">Any method</option>
          {METHOD_OPTIONS.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </label>
      <label className={runStyles.field}>
        Path
        <input
          type="search"
          className={runStyles.input}
          placeholder="/api/submissions"
          value={pathDraft}
          onChange={(e) => setPathDraft(e.target.value)}
        />
      </label>
      <label className={runStyles.field}>
        User
        <input
          type="search"
          className={runStyles.input}
          placeholder="Search by email"
          value={userDraft}
          onChange={(e) => setUserDraft(e.target.value)}
        />
      </label>
      <label className={runStyles.checkboxField}>
        <input
          type="checkbox"
          checked={filters.hasLogs}
          onChange={(e) => set({ hasLogs: e.target.checked })}
        />
        Has errors or warnings
      </label>
      <label className={runStyles.checkboxField}>
        <input
          type="checkbox"
          checked={filters.flagged}
          onChange={(e) => set({ flagged: e.target.checked })}
        />
        Only flagged requests
      </label>
    </>
  );
}

function AppLogFilters({
  filters,
  set,
}: {
  filters: AdminLogsFilters;
  set: (patch: Partial<AdminLogsFilters>) => void;
}) {
  const [searchDraft, setSearchDraft] = useDebouncedText(filters.search, (search) => set({ search }));

  return (
    <>
      <label className={runStyles.field}>
        Level
        <select
          className={runStyles.select}
          value={filters.level ?? ''}
          onChange={(e) => set({ level: LOG_LEVEL_OPTIONS.find((l) => l === e.target.value) ?? null })}
        >
          <option value="">Any level</option>
          {LOG_LEVEL_OPTIONS.map((l) => (
            <option key={l} value={l}>
              {LOG_LEVEL_LABELS[l]}
            </option>
          ))}
        </select>
      </label>
      <label className={runStyles.field}>
        Source
        <select
          className={runStyles.select}
          value={filters.source ?? ''}
          onChange={(e) =>
            set({ source: LOG_SOURCE_OPTIONS.find((s) => s === e.target.value) ?? null })
          }
        >
          <option value="">API and workers</option>
          {LOG_SOURCE_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {LOG_SOURCE_LABELS[s]}
            </option>
          ))}
        </select>
      </label>
      <label className={runStyles.field}>
        Search
        <input
          type="search"
          className={runStyles.input}
          placeholder="Message or context"
          value={searchDraft}
          onChange={(e) => setSearchDraft(e.target.value)}
        />
      </label>
    </>
  );
}

const REQUEST_CELLS: SkeletonCell[] = [
  { label: 'Request', width: '34ch', hasSub: true },
  { label: 'Status', width: '52px', kind: 'pill' },
  { label: 'User', width: '20ch', hasSub: true },
  { label: 'When', width: '14ch', hasSub: true },
  { label: 'Duration', width: '6ch' },
  { label: 'Problems', width: '16ch' },
];

const LOG_CELLS: SkeletonCell[] = [
  { label: 'Level', width: '68px', kind: 'pill' },
  { label: 'Message', width: '44ch', hasSub: true },
  { label: 'Source', width: '9ch', hasSub: true },
  { label: 'When', width: '14ch', hasSub: true },
  { label: 'Linked to', width: '16ch' },
];

function RequestsTable({
  requests,
  loading,
  now,
  requestHref,
}: {
  requests: RequestLogListItemDto[];
  /** Shows placeholder rows */
  loading: boolean;
  now: number;
  requestHref: (id: number) => string;
}) {
  return (
    <div className={runStyles.tableWrapper}>
      <table className={runStyles.table}>
        <thead>
          <tr>
            <th scope="col">Request</th>
            <th scope="col">Status</th>
            <th scope="col">User</th>
            <th scope="col">When</th>
            <th scope="col">Duration</th>
            <th scope="col">Problems</th>
          </tr>
        </thead>
        <tbody>
          {loading && <SkeletonTableRows cells={REQUEST_CELLS} rows={8} subClassName={runStyles.cellSub} />}
          {requests.map((req) => (
            <tr key={req.id}>
              <td data-label="Request">
                <AppLink href={requestHref(req.id)} className={runStyles.rowLink} isRow>
                  <span className={`${runStyles.cellMain} ${runStyles.mono}`}>
                    {req.method} {req.path}
                  </span>
                </AppLink>
                {req.route && req.route !== req.path && (
                  <span className={`${runStyles.cellSub} ${runStyles.mono}`}>{req.route}</span>
                )}
              </td>
              <td data-label="Status">
                <StatusCodePill statusCode={req.statusCode} />
              </td>
              <td data-label="User">
                <span className={runStyles.cellMain}>{req.userEmail ?? 'Not signed in'}</span>
                {req.userRoles && req.userRoles.length > 0 && <span className={runStyles.cellSub}>{rolesLabel(req.userRoles)}</span>}
              </td>
              <td data-label="When">
                <span className={runStyles.cellMain}>{formatRelativeTime(req.createdAt, now)}</span>
                <span className={runStyles.cellSub}>{formatDateTime(req.createdAt)}</span>
              </td>
              <td data-label="Duration">
                <span className={runStyles.cellMain}>{formatRequestDuration(req.durationMs)}</span>
                <FlaggedPill overMs={req.flaggedOverMs} />
              </td>
              <td data-label="Problems">
                {req.errorMessage && (
                  <span className={`${runStyles.cellMain} ${runStyles.cellError}`}>
                    {req.errorName}: {req.errorMessage}
                  </span>
                )}
                {req.errorCount + req.warnCount > 0 ? (
                  <span className={runStyles.cellSub}>
                    {req.errorCount} error{req.errorCount === 1 ? '' : 's'}, {req.warnCount} warning
                    {req.warnCount === 1 ? '' : 's'}
                  </span>
                ) : (
                  !req.errorMessage && <span className={runStyles.cellSub}>–</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LogsTable({
  logs,
  loading,
  now,
  expandedLog,
  onToggleLog,
  onShowRequest,
  gradingRunHref,
}: {
  logs: AppLogListItemDto[];
  /** Shows placeholder rows */
  loading: boolean;
  now: number;
  expandedLog: ExpandedLog | null;
  onToggleLog: (id: number) => void;
  onShowRequest: (requestId: string) => void;
  gradingRunHref: ((runId: number) => string) | null;
}) {
  return (
    <div className={runStyles.tableWrapper}>
      <table className={runStyles.table}>
        <thead>
          <tr>
            <th scope="col">Level</th>
            <th scope="col">Message</th>
            <th scope="col">Source</th>
            <th scope="col">When</th>
            <th scope="col">Linked to</th>
          </tr>
        </thead>
        <tbody>
          {loading && <SkeletonTableRows cells={LOG_CELLS} rows={8} subClassName={runStyles.cellSub} />}
          {logs.map((log) => {
            const expanded = expandedLog?.id === log.id ? expandedLog : null;
            return (
              <Fragment key={log.id}>
                <tr>
                  <td data-label="Level">
                    <LogLevelPill level={log.level} />
                  </td>
                  <td data-label="Message">
                    <button
                      type="button"
                      className={styles.logRowButton}
                      onClick={() => onToggleLog(log.id)}
                      aria-expanded={expanded !== null}
                    >
                      <span className={`${runStyles.cellMain} ${styles.logMessage}`}>{log.message}</span>
                    </button>
                    {log.context && <span className={runStyles.cellSub}>{log.context}</span>}
                  </td>
                  <td data-label="Source">
                    <span className={runStyles.cellMain}>{LOG_SOURCE_LABELS[log.source]}</span>
                    <span className={`${runStyles.cellSub} ${runStyles.mono}`}>{log.processId}</span>
                  </td>
                  <td data-label="When">
                    <span className={runStyles.cellMain}>{formatRelativeTime(log.createdAt, now)}</span>
                    <span className={runStyles.cellSub}>{formatDateTime(log.createdAt)}</span>
                  </td>
                  <td data-label="Linked to">
                    {log.requestId && (
                      <button
                        type="button"
                        className={runStyles.clearFilters}
                        onClick={() => onShowRequest(log.requestId ?? '')}
                        title="Show the request this came from"
                      >
                        {log.request ?? `Request ${shortRequestId(log.requestId)}`}
                      </button>
                    )}
                    {log.gradingRunId !== null &&
                      (gradingRunHref ? (
                        <AppLink href={gradingRunHref(log.gradingRunId)} className={runStyles.backLink}>
                          <span className={runStyles.cellSub}>Grading run #{log.gradingRunId}</span>
                        </AppLink>
                      ) : (
                        <span className={runStyles.cellSub}>Grading run #{log.gradingRunId}</span>
                      ))}
                    {!log.requestId && log.gradingRunId === null && (
                      <span className={runStyles.cellSub}>–</span>
                    )}
                  </td>
                </tr>
                {expanded && (
                  <tr>
                    <td colSpan={5} className={styles.expandedCell}>
                      {expanded.error ? (
                        <span className={runStyles.errorText}>{expanded.error}</span>
                      ) : !expanded.detail ? (
                        <span className={runStyles.cellSub}>
                          <Skeleton width="60%" />
                        </span>
                      ) : expanded.detail.stack || expanded.detail.meta ? (
                        <>
                          {expanded.detail.stack && (
                            <pre className={runStyles.logPre}>{expanded.detail.stack}</pre>
                          )}
                          {expanded.detail.meta && (
                            <pre className={runStyles.logPre}>
                              {JSON.stringify(expanded.detail.meta, null, 2)}
                            </pre>
                          )}
                        </>
                      ) : (
                        <span className={runStyles.cellSub}>No stack trace or extra details.</span>
                      )}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function AdminLogsView({
  filters,
  onFiltersChange,
  requests,
  logs,
  loading,
  error,
  onRetry,
  hasMore,
  loadingMore,
  onLoadMore,
  onRefresh,
  live,
  onLiveChange,
  lastUpdatedAt,
  requestHref,
  gradingRunHref,
  expandedLog,
  onToggleLog,
  canManage,
  settings,
  settingsOpen,
  onOpenSettings,
  onCloseSettings,
  settingsDraft,
  onSettingsDraftChange,
  onSaveSettings,
  savingSettings,
  settingsMessage,
}: AdminLogsViewProps) {
  const now = lastUpdatedAt ?? 0;
  const set = (patch: Partial<AdminLogsFilters>) => onFiltersChange({ ...filters, ...patch });
  const isRequests = filters.tab === 'requests';
  const rows = isRequests ? requests.length : logs.length;
  const isFirstLoad = loading && rows === 0;

  const isFiltered = isRequests
    ? filters.status !== null ||
      filters.method !== null ||
      filters.path !== '' ||
      filters.user !== '' ||
      filters.hasLogs ||
      filters.flagged
    : filters.level !== null || filters.source !== null || filters.search !== '';
  const anyFilter =
    isFiltered || filters.range !== DEFAULT_LOG_FILTERS.range || filters.requestId !== null;

  const tabs: { key: LogsTab; label: string }[] = [
    { key: 'requests', label: 'Requests' },
    { key: 'logs', label: 'Errors and warnings' },
  ];

  return (
    <div className={runStyles.container}>
      <div className={runStyles.titleWrapper}>
        <div className={runStyles.titleRow}>
          <h1 className={runStyles.title}>Logs</h1>
          <div className={runStyles.titleLine} aria-hidden="true" />
          {canManage && (
            <button
              type="button"
              className={runStyles.button}
              onClick={onOpenSettings}
              disabled={!settings}
            >
              Settings
            </button>
          )}
        </div>
        <p className={runStyles.subtitle}>
          <LoadingText loading={isFirstLoad && !settings} width="44ch">
            {settings
              ? `Recording ${settings.requestLogMode === 'ALL' ? 'all requests' : 'failed and slow requests'} · ${settings.logRetentionDays}-day retention.`
              : // A space keeps the line's height when the settings arrive after the rows
                String.fromCharCode(160)}
          </LoadingText>
        </p>
      </div>

      <LoggingSettingsModal
        isOpen={settingsOpen}
        settings={settings}
        draft={settingsDraft}
        onDraftChange={onSettingsDraftChange}
        onSave={onSaveSettings}
        onClose={onCloseSettings}
        saving={savingSettings}
        message={settingsMessage}
      />

      <div className={styles.tabs} role="tablist" aria-label="Log type">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={filters.tab === tab.key}
            className={`${styles.tab} ${filters.tab === tab.key ? styles.tabActive : ''}`}
            onClick={() => set({ tab: tab.key })}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className={runStyles.filters}>
        {/* Keyed by tab so each tab's text boxes start from its own filters */}
        {isRequests ? (
          <RequestFilters key="requests" filters={filters} set={set} />
        ) : (
          <AppLogFilters key="logs" filters={filters} set={set} />
        )}
        <label className={runStyles.field}>
          Time
          <select
            className={runStyles.select}
            value={filters.range}
            disabled={filters.requestId !== null}
            onChange={(e) =>
              set({
                range:
                  RUN_RANGE_OPTIONS.find((r): r is RunTimeRange => r === e.target.value) ??
                  DEFAULT_LOG_FILTERS.range,
              })
            }
          >
            {RUN_RANGE_OPTIONS.map((r) => (
              <option key={r} value={r}>
                {RUN_RANGE_LABELS[r]}
              </option>
            ))}
          </select>
        </label>
        <label className={runStyles.checkboxField}>
          <input type="checkbox" checked={live} onChange={(e) => onLiveChange(e.target.checked)} />
          Live updates
        </label>
        {live ? (
          <span className={`${runStyles.pill} ${runStyles.pillRunning}`} role="status">
            <span className={runStyles.pillDot} aria-hidden="true" />
            Live
          </span>
        ) : (
          <button type="button" className={runStyles.button} onClick={onRefresh}>
            Refresh
          </button>
        )}
        {anyFilter && (
          <button
            type="button"
            className={runStyles.clearFilters}
            onClick={() => onFiltersChange({ ...DEFAULT_LOG_FILTERS, tab: filters.tab })}
          >
            Clear filters
          </button>
        )}
      </div>

      {filters.requestId && (
        <p className={`${runStyles.notice} ${styles.filterChip}`}>
          Showing only request <span className={runStyles.mono}>{filters.requestId}</span>
          <button type="button" className={runStyles.clearFilters} onClick={() => set({ requestId: null })}>
            Show all
          </button>
        </p>
      )}

      {!isFirstLoad && error ? (
        <LoadError message={error} onRetry={onRetry} />
      ) : !isFirstLoad && rows === 0 ? (
        <div className={runStyles.emptyState}>
          {filters.requestId && isRequests
            ? 'Request not recorded under current logging settings.'
            : isFiltered
              ? 'Nothing matches these filters.'
              : isRequests
                ? 'No requests recorded in this time range.'
                : 'No errors or warnings in this time range.'}
        </div>
      ) : isRequests ? (
        <RequestsTable requests={requests} loading={isFirstLoad} now={now} requestHref={requestHref} />
      ) : (
        <LogsTable
          logs={logs}
          loading={isFirstLoad}
          now={now}
          expandedLog={expandedLog}
          onToggleLog={onToggleLog}
          onShowRequest={(requestId) => set({ tab: 'requests', requestId })}
          gradingRunHref={gradingRunHref}
        />
      )}

      {hasMore && (
        <div className={runStyles.loadMore}>
          <button type="button" className={runStyles.button} onClick={onLoadMore} disabled={loadingMore}>
            {loadingMore ? 'Loading...' : 'Load more'}
          </button>
        </div>
      )}
    </div>
  );
}
