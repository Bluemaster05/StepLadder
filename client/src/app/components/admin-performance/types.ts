import type {
  EndpointLimitsDto,
  EndpointPerformanceDto,
  LatencyDto,
  RequestPerformanceDto,
  RequestPerformanceQuery,
  ServerPerformanceDto,
} from '@/lib/api/admin-performance.api';
import type { RequestLogListItemDto } from '@/lib/api/admin-logs.api';
import type { RunTimeRange } from '@/app/components/grading-runs/types';

export type {
  EndpointLimitsDto,
  EndpointPerformanceDto,
  LatencyDto,
  RequestLogListItemDto,
  RequestPerformanceDto,
  ServerPerformanceDto,
};

export type PerformanceRange = Exclude<RunTimeRange, 'all'>;
export type HttpMethod = NonNullable<RequestPerformanceQuery['method']>;

export const PERFORMANCE_RANGE_OPTIONS: PerformanceRange[] = ['1h', '24h', '7d', '30d'];

const RANGE_MS: Record<PerformanceRange, number> = {
  '1h': 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
};

export interface EndpointKey {
  method: HttpMethod;
  route: string;
}

/** What the page shows. Kept in the URL so a view can be shared. */
export interface PerformanceFilters {
  range: PerformanceRange;
  /** Only this endpoint, or every endpoint. */
  endpoint: EndpointKey | null;
}

export const DEFAULT_PERFORMANCE_FILTERS: PerformanceFilters = { range: '24h', endpoint: null };

export function performanceFiltersFromSearchParams(params: URLSearchParams): PerformanceFilters {
  const method = params.get('method');
  const route = params.get('route');
  return {
    range:
      PERFORMANCE_RANGE_OPTIONS.find((range) => range === params.get('range')) ??
      DEFAULT_PERFORMANCE_FILTERS.range,
    endpoint: method && route ? { method, route } : null,
  };
}

export function performanceFiltersToSearchParams(filters: PerformanceFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.range !== DEFAULT_PERFORMANCE_FILTERS.range) params.set('range', filters.range);
  if (filters.endpoint) {
    params.set('method', filters.endpoint.method);
    params.set('route', filters.endpoint.route);
  }
  return params;
}

export function rangeBounds(range: PerformanceRange, nowMs: number): { from: string; to: string } {
  return {
    from: new Date(nowMs - RANGE_MS[range]).toISOString(),
    to: new Date(nowMs).toISOString(),
  };
}

/** The endpoint limits form as typed, before it is saved. */
export interface EndpointLimitsDraft {
  // Empty uses the platform's limit
  slowRequestMs: string;
  flag: boolean;
  flagOverMs: string;
}

export function limitsToDraft({ slowRequestMs, flagOverMs }: EndpointLimitsDto): EndpointLimitsDraft {
  return {
    slowRequestMs: slowRequestMs === null ? '' : String(slowRequestMs),
    flag: flagOverMs !== null,
    flagOverMs: flagOverMs === null ? '' : String(flagOverMs),
  };
}

const MAX_LIMIT_MS = 600_000;

/** The limits a draft stands for, or null if a number in it isn't usable. */
export function draftToLimits(draft: EndpointLimitsDraft): EndpointLimitsDto | null {
  const slowRequestMs = draft.slowRequestMs.trim() === '' ? null : Number(draft.slowRequestMs);
  const flagOverMs = draft.flag ? Number(draft.flagOverMs) : null;
  const usable = [slowRequestMs, flagOverMs].every(
    (ms) => ms === null || (Number.isInteger(ms) && ms >= 1 && ms <= MAX_LIMIT_MS)
  );
  return usable ? { slowRequestMs, flagOverMs } : null;
}

export type EndpointSortKey =
  | 'totalMs'
  | 'count'
  | 'p50Ms'
  | 'p95Ms'
  | 'p99Ms'
  | 'maxMs'
  | 'dbShare'
  | 'avgQueries'
  | 'errorCount';

/** The part of the time spent waiting on the database, 0 to 1. */
export function dbShare({ avgMs, avgDbMs }: Pick<LatencyDto, 'avgMs' | 'avgDbMs'>): number | null {
  if (avgMs === null || avgDbMs === null || avgMs === 0) return null;
  return Math.min(1, avgDbMs / avgMs);
}

/** The numbers both an endpoint and a section of them have. */
type EndpointNumbers = Omit<EndpointPerformanceDto, 'method' | 'route' | 'controller' | 'slowCount' | 'limits'>;

function sortValue(endpoint: EndpointNumbers, key: EndpointSortKey): number {
  return (key === 'dbShare' ? dbShare(endpoint) : endpoint[key]) ?? -1;
}

/** Highest first: every column is one where more is worse (or busier). */
export function sortEndpoints<T extends EndpointNumbers>(endpoints: T[], key: EndpointSortKey): T[] {
  return [...endpoints].sort((a, b) => sortValue(b, key) - sortValue(a, key));
}

/** One controller's endpoints, with their numbers put together. */
export interface EndpointSection extends EndpointNumbers {
  name: string;
  endpoints: EndpointPerformanceDto[];
}

const OTHER_SECTION = 'Other';

function highest(values: (number | null)[]): number | null {
  const known = values.filter((value) => value !== null);
  return known.length === 0 ? null : Math.max(...known);
}

/**
 * Endpoints by the controller that handles them. Counts and averages cover the whole
 * section. Percentiles can't be combined, so a section shows its slowest endpoint's.
 */
export function groupEndpoints(endpoints: EndpointPerformanceDto[]): EndpointSection[] {
  const byName = new Map<string, EndpointPerformanceDto[]>();
  for (const endpoint of endpoints) {
    const name = endpoint.controller ?? OTHER_SECTION;
    byName.set(name, [...(byName.get(name) ?? []), endpoint]);
  }
  return [...byName].map(([name, members]) => {
    const sum = (value: (e: EndpointPerformanceDto) => number) =>
      members.reduce((total, e) => total + value(e), 0);
    const count = sum((e) => e.count);
    const average = (key: 'avgMs' | 'avgDbMs' | 'avgQueries') =>
      count === 0 ? null : sum((e) => (e[key] ?? 0) * e.count) / count;
    return {
      name,
      endpoints: members,
      count,
      totalMs: sum((e) => e.totalMs),
      errorCount: sum((e) => e.errorCount),
      flaggedCount: sum((e) => e.flaggedCount),
      p50Ms: highest(members.map((e) => e.p50Ms)),
      p95Ms: highest(members.map((e) => e.p95Ms)),
      p99Ms: highest(members.map((e) => e.p99Ms)),
      maxMs: highest(members.map((e) => e.maxMs)),
      avgMs: average('avgMs'),
      avgDbMs: average('avgDbMs'),
      avgQueries: average('avgQueries'),
    };
  });
}

export const MANY_QUERIES = 20;

/** Where to start looking, when an endpoint's numbers point somewhere. */
export function endpointHint(
  endpoint: EndpointPerformanceDto,
  /** For endpoints without a slow limit of their own. */
  defaultSlowRequestMs: number
): string | null {
  if (endpoint.avgQueries !== null && endpoint.avgQueries >= MANY_QUERIES) {
    return 'Runs many queries per request, maybe one per row in a loop';
  }
  const slowLimit = endpoint.limits.slowRequestMs ?? defaultSlowRequestMs;
  if (endpoint.p95Ms === null || endpoint.p95Ms < slowLimit) return null;
  const share = dbShare(endpoint);
  if (share === null) return null;
  return share >= 0.5
    ? 'Often slow, mostly waiting on the database'
    : 'Often slow, mostly outside the database';
}

export function formatPercent(share: number | null): string {
  return share === null ? '–' : `${Math.round(share * 100)}%`;
}

export function formatCount(value: number): string {
  return value.toLocaleString();
}

export function formatAverage(value: number | null): string {
  if (value === null) return '–';
  return value < 10 ? String(Math.round(value * 10) / 10) : String(Math.round(value));
}
