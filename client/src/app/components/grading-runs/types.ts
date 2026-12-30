import type {
  ActivityEntryDto,
  ActivityStatus,
  ActivitySummaryDto,
  WorkspaceChangeDto,
  GradingRunListItemDto,
  GradingRunPhase,
  GradingRunTrigger,
  GradingRunsFilterQuery,
  GradingRunsScopeQuery,
} from '@/lib/api/grading-runs.api';
import type { GradingStatus } from '@/app/components/grading-status/types';
import { formatDuration } from '@/app/components/grading-status/types';

export type {
  ActivityEntryDto,
  ActivityStatus,
  ActivitySummaryDto,
  WorkspaceChangeDto,
  GradingRunListItemDto,
  GradingRunPhase,
  GradingRunTrigger,
  GradingStatus,
};

export type GradingRunsRole = 'teacher' | 'ta';

export type RunTimeRange = '1h' | '24h' | '7d' | '30d' | 'all';

/** What the runs views are filtered by. Kept in the URL so a view can be shared. */
export interface GradingRunsFilters {
  courseId: number | null;
  assignmentId: number | null;
  stepId: number | null;
  status: GradingStatus | null;
  trigger: GradingRunTrigger | null;
  range: RunTimeRange;
  student: string;
  includeStaff: boolean;
}

export const DEFAULT_RUN_FILTERS: GradingRunsFilters = {
  courseId: null,
  assignmentId: null,
  stepId: null,
  status: null,
  trigger: null,
  range: '24h',
  student: '',
  includeStaff: true,
};

/** Course and assignment fixed by the route (the assignment-scoped view). */
export interface FixedRunScope {
  courseId?: number;
  assignmentId?: number;
}

export const RUN_STATUS_OPTIONS: GradingStatus[] = ['QUEUED', 'RUNNING', 'GRADED', 'ERROR'];
export const RUN_TRIGGER_OPTIONS: GradingRunTrigger[] = ['SUBMISSION', 'REGRADE', 'RETRY_AFTER_CRASH'];
export const RUN_RANGE_OPTIONS: RunTimeRange[] = ['1h', '24h', '7d', '30d', 'all'];

export const RUN_STATUS_LABELS: Record<GradingStatus, string> = {
  QUEUED: 'Queued',
  RUNNING: 'Running',
  AWAITING_REVIEW: 'Awaiting review',
  GRADED: 'Graded',
  ERROR: 'Failed',
};

export const RUN_TRIGGER_LABELS: Record<GradingRunTrigger, string> = {
  SUBMISSION: 'Submission',
  REGRADE: 'Re-run',
  RETRY_AFTER_CRASH: 'Retry after crash',
};

export const RUN_PHASE_LABELS: Record<GradingRunPhase, string> = {
  SETUP: 'Setting up the grader image',
  PREPARE: 'Preparing the workspace',
  RUN: 'Running the grader',
  READ_OUTPUT: 'Reading out/out.json',
};

export const ACTIVITY_STATUS_LABELS: Record<ActivityStatus, string> = {
  NOT_REQUESTED: 'Not recorded',
  RECORDED: 'Recorded',
  TRUNCATED: 'Truncated at size limit',
  LOST: 'Lost (container stopped before save)',
  FAILED: 'Recording failed',
};

/** One activity entry as a line: detail, the result when it isn't "0", and ×N when repeated. */
export function formatActivityEntry(entry: ActivityEntryDto): string {
  const result = entry.result && entry.result !== '0' ? ` = ${entry.result}` : '';
  const count = entry.count > 1 ? ` ×${entry.count}` : '';
  return `${entry.detail}${result}${count}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const RUN_RANGE_LABELS: Record<RunTimeRange, string> = {
  '1h': 'Last hour',
  '24h': 'Last 24 hours',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  all: 'All time',
};

const RANGE_MS: Record<Exclude<RunTimeRange, 'all'>, number> = {
  '1h': 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
};

function positiveInt(value: string | null): number | null {
  if (!value) return null;
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function oneOf<T extends string>(value: string | null, options: readonly T[]): T | null {
  return options.find((o) => o === value) ?? null;
}

export function filtersFromSearchParams(params: URLSearchParams): GradingRunsFilters {
  return {
    courseId: positiveInt(params.get('courseId')),
    assignmentId: positiveInt(params.get('assignmentId')),
    stepId: positiveInt(params.get('stepId')),
    status: oneOf(params.get('status'), RUN_STATUS_OPTIONS),
    trigger: oneOf(params.get('trigger'), RUN_TRIGGER_OPTIONS),
    range: oneOf(params.get('range'), RUN_RANGE_OPTIONS) ?? DEFAULT_RUN_FILTERS.range,
    student: params.get('student') ?? '',
    includeStaff: params.get('includeStaff') !== 'false',
  };
}

/** Only non-default values, so URLs stay short. Course/assignment are left out when the route fixes them. */
export function filtersToSearchParams(filters: GradingRunsFilters, fixed: FixedRunScope = {}): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.courseId && !fixed.courseId) params.set('courseId', String(filters.courseId));
  if (filters.assignmentId && !fixed.assignmentId) params.set('assignmentId', String(filters.assignmentId));
  if (filters.stepId) params.set('stepId', String(filters.stepId));
  if (filters.status) params.set('status', filters.status);
  if (filters.trigger) params.set('trigger', filters.trigger);
  if (filters.range !== DEFAULT_RUN_FILTERS.range) params.set('range', filters.range);
  if (filters.student.trim()) params.set('student', filters.student.trim());
  if (!filters.includeStaff) params.set('includeStaff', 'false');
  return params;
}

/** Filters with the route's fixed course/assignment applied. */
export function withFixedScope(filters: GradingRunsFilters, fixed: FixedRunScope): GradingRunsFilters {
  return {
    ...filters,
    courseId: fixed.courseId ?? filters.courseId,
    assignmentId: fixed.assignmentId ?? filters.assignmentId,
  };
}

/** The part of the filters that the health endpoint takes. */
export function toScopeQuery(filters: GradingRunsFilters): GradingRunsScopeQuery {
  return {
    courseId: filters.courseId ?? undefined,
    assignmentId: filters.assignmentId ?? undefined,
    stepId: filters.stepId ?? undefined,
    includeStaff: filters.includeStaff ? undefined : false,
  };
}

/** Query for the list and summary endpoints. The time range is measured back from `nowMs`. */
export function toFilterQuery(filters: GradingRunsFilters, nowMs: number): GradingRunsFilterQuery {
  return {
    ...toScopeQuery(filters),
    status: filters.status ?? undefined,
    trigger: filters.trigger ?? undefined,
    student: filters.student.trim() || undefined,
    from: filters.range === 'all' ? undefined : new Date(nowMs - RANGE_MS[filters.range]).toISOString(),
  };
}

export function isRunActive(status: GradingStatus): boolean {
  return status === 'QUEUED' || status === 'RUNNING';
}

/** Queue wait and grading time, still counting for runs in progress. */
export function liveRunTimings(run: GradingRunListItemDto, nowMs: number) {
  const queued = new Date(run.queuedAt).getTime();
  const started = run.startedAt ? new Date(run.startedAt).getTime() : null;
  const finished = run.finishedAt ? new Date(run.finishedAt).getTime() : null;
  return {
    queueWaitMs: Math.max(0, (started ?? finished ?? nowMs) - queued),
    durationMs: started === null ? null : Math.max(0, (finished ?? nowMs) - started),
  };
}

export function formatRelativeTime(iso: string, nowMs: number): string {
  const ms = nowMs - new Date(iso).getTime();
  // A run held back by its step's grading delay is queued later
  if (ms < -5000) return `in ${formatDuration(-ms)}`;
  if (ms < 5000) return 'just now';
  return `${formatDuration(ms)} ago`;
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    // Only when it isn't this year
    ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatScore(score: number | null, points: number): string | null {
  if (score === null) return null;
  const rounded = Math.round(score * 100) / 100;
  return `${rounded}/${points}`;
}

export function runLocationLabel(run: Pick<GradingRunListItemDto, 'courseTitle' | 'assignmentTitle' | 'stepOrder'>): string {
  return `${run.courseTitle} › ${run.assignmentTitle} › Step ${run.stepOrder}`;
}

export interface RunFilterOption {
  id: number;
  label: string;
}

/** Choices for the course / assignment / step dropdowns. */
export interface RunFilterOptions {
  courses: RunFilterOption[];
  assignments: RunFilterOption[];
  steps: RunFilterOption[];
}
