import type {
  AppLogDetailDto,
  AppLogListItemDto,
  AppLogsQuery,
  LoggingSettingsDto,
  LogLevel,
  LogSource,
  RequestLogDetailDto,
  RequestLogListItemDto,
  RequestLogMode,
  RequestLogsQuery,
} from '@/lib/api/admin-logs.api';
import { RUN_RANGE_OPTIONS, type RunTimeRange } from '@/app/components/grading-runs/types';
import { formatDuration } from '@/app/components/grading-status';

export type {
  AppLogDetailDto,
  AppLogListItemDto,
  LoggingSettingsDto,
  LogLevel,
  LogSource,
  RequestLogDetailDto,
  RequestLogListItemDto,
  RequestLogMode,
};

export type LogsTab = 'requests' | 'logs';
export type StatusClass = NonNullable<RequestLogsQuery['status']>;
export type HttpMethod = NonNullable<RequestLogsQuery['method']>;

export interface AdminLogsFilters {
  tab: LogsTab;
  range: RunTimeRange;
  // Requests tab
  status: StatusClass | null;
  method: HttpMethod | null;
  path: string;
  user: string;
  hasLogs: boolean;
  flagged: boolean;
  // Logs tab
  level: LogLevel | null;
  source: LogSource | null;
  search: string;
  // Both tabs: narrow to one request, e.g. from a log's "request" link
  requestId: string | null;
}

export const DEFAULT_LOG_FILTERS: AdminLogsFilters = {
  tab: 'requests',
  range: '24h',
  status: null,
  method: null,
  path: '',
  user: '',
  hasLogs: false,
  flagged: false,
  level: null,
  source: null,
  search: '',
  requestId: null,
};

export const STATUS_CLASS_OPTIONS: StatusClass[] = ['2xx', '3xx', '4xx', '5xx'];
export const METHOD_OPTIONS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
export const LOG_LEVEL_OPTIONS: LogLevel[] = ['FATAL', 'ERROR', 'WARN'];
export const LOG_SOURCE_OPTIONS: LogSource[] = ['API', 'WORKER'];

export const LOG_LEVEL_LABELS: Record<LogLevel, string> = {
  FATAL: 'Fatal',
  ERROR: 'Error',
  WARN: 'Warning',
  INFO: 'Info',
  DEBUG: 'Debug',
};

export const LOG_SOURCE_LABELS: Record<LogSource, string> = {
  API: 'API',
  WORKER: 'Grading worker',
  SANDBOX: 'Playground sandbox',
};

export const REQUEST_LOG_MODE_LABELS: Record<RequestLogMode, string> = {
  ERRORS: 'Failed and slow requests (5xx, an error was logged, or slower than the limit below)',
  ALL: 'Every request',
};

/** The settings form as typed, before it is saved. */
export interface LoggingSettingsDraft {
  requestLogMode: RequestLogMode;
  logRetentionDays: string;
  slowRequestMs: string;
}

/** A log row the admin opened, with its stack once loaded. */
export interface ExpandedLog {
  id: number;
  detail: AppLogDetailDto | null;
  error: string | null;
}

function pick<T extends string>(options: readonly T[], value: string | null): T | null {
  return options.find((option) => option === value) ?? null;
}

export function logFiltersFromSearchParams(params: URLSearchParams): AdminLogsFilters {
  return {
    tab: params.get('tab') === 'logs' ? 'logs' : 'requests',
    range: pick(RUN_RANGE_OPTIONS, params.get('range')) ?? DEFAULT_LOG_FILTERS.range,
    status: pick(STATUS_CLASS_OPTIONS, params.get('status')),
    method: pick(METHOD_OPTIONS, params.get('method')),
    path: params.get('path') ?? '',
    user: params.get('user') ?? '',
    hasLogs: params.get('hasLogs') === 'true',
    flagged: params.get('flagged') === 'true',
    level: pick(LOG_LEVEL_OPTIONS, params.get('level')),
    source: pick(LOG_SOURCE_OPTIONS, params.get('source')),
    search: params.get('search') ?? '',
    requestId: params.get('requestId'),
  };
}

export function logFiltersToSearchParams(filters: AdminLogsFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.tab !== DEFAULT_LOG_FILTERS.tab) params.set('tab', filters.tab);
  if (filters.range !== DEFAULT_LOG_FILTERS.range) params.set('range', filters.range);
  if (filters.status) params.set('status', filters.status);
  if (filters.method) params.set('method', filters.method);
  if (filters.path) params.set('path', filters.path);
  if (filters.user) params.set('user', filters.user);
  if (filters.hasLogs) params.set('hasLogs', 'true');
  if (filters.flagged) params.set('flagged', 'true');
  if (filters.level) params.set('level', filters.level);
  if (filters.source) params.set('source', filters.source);
  if (filters.search) params.set('search', filters.search);
  if (filters.requestId) params.set('requestId', filters.requestId);
  return params;
}

const RANGE_MS: Record<RunTimeRange, number | null> = {
  '1h': 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
  all: null,
};

function fromOf(filters: AdminLogsFilters, nowMs: number): string | undefined {
  // A single request is shown whenever it happened
  if (filters.requestId) return undefined;
  const span = RANGE_MS[filters.range];
  return span === null ? undefined : new Date(nowMs - span).toISOString();
}

export function toRequestLogsQuery(filters: AdminLogsFilters, nowMs: number): RequestLogsQuery {
  return {
    from: fromOf(filters, nowMs),
    status: filters.status ?? undefined,
    method: filters.method ?? undefined,
    path: filters.path || undefined,
    user: filters.user || undefined,
    hasLogs: filters.hasLogs || undefined,
    flagged: filters.flagged || undefined,
    requestId: filters.requestId ?? undefined,
  };
}

export function toAppLogsQuery(filters: AdminLogsFilters, nowMs: number): AppLogsQuery {
  return {
    from: fromOf(filters, nowMs),
    level: filters.level ?? undefined,
    source: filters.source ?? undefined,
    search: filters.search || undefined,
    requestId: filters.requestId ?? undefined,
  };
}

/** Pretty-prints JSON bodies; anything else is shown as it was stored. */
export function formatBody(text: string | null): string | null {
  if (!text) return null;
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

export function formatJson(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return JSON.stringify(value, null, 2);
}

/** Requests are usually well under a second, so short ones show milliseconds. */
export function formatRequestDuration(ms: number): string {
  // Non-breaking spaces keep the unit beside its number in narrow columns
  if (ms < 10) return `${Math.round(ms * 10) / 10}\u00a0ms`;
  if (ms < 999.5) return `${Math.round(ms)}\u00a0ms`;
  // Up to a minute, a fraction still matters: 1.9 s isn't 1 s
  if (ms < 60_000) return `${Math.round(ms / 100) / 10}\u00a0s`;
  return formatDuration(ms).replaceAll(' ', ' ');
}

const ROLE_LABELS: Record<string, string> = {
  STUDENT: 'Student',
  TEACHER: 'Teacher',
  PLATFORM_ADMIN: 'Platform admin',
};

export function rolesLabel(roles: string[] | null): string | null {
  return roles === null || roles.length === 0
    ? null
    : roles.map((role) => ROLE_LABELS[role] ?? role).join(' and ');
}

export function shortRequestId(requestId: string): string {
  return requestId.slice(0, 8);
}
