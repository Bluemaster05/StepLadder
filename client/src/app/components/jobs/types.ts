import type {
  JobRunDto,
  JobRunStatus,
  JobRunTrigger,
  PlatformJobDto,
} from '@/lib/api/admin-jobs.api';
import { formatDuration } from '@/app/components/grading-status/types';

export type { JobRunDto, JobRunStatus, JobRunTrigger, PlatformJobDto };

export const JOB_RUN_STATUS_LABELS: Record<JobRunStatus, string> = {
  RUNNING: 'Running',
  SUCCEEDED: 'Succeeded',
  FAILED: 'Failed',
};

const MINUTE = 1;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The schedules offered in the picker. The server accepts 15 minutes to 30 days. */
export const SCHEDULE_PRESETS: { everyMinutes: number; label: string }[] = [
  { everyMinutes: 15, label: 'Every 15 minutes' },
  { everyMinutes: HOUR, label: 'Every hour' },
  { everyMinutes: 6 * HOUR, label: 'Every 6 hours' },
  { everyMinutes: 12 * HOUR, label: 'Every 12 hours' },
  { everyMinutes: DAY, label: 'Every day' },
  { everyMinutes: 7 * DAY, label: 'Every week' },
];

/** "Every 6 hours", or "Every 90 minutes" for a schedule that isn't a preset. */
export function scheduleLabel(everyMinutes: number): string {
  const preset = SCHEDULE_PRESETS.find((p) => p.everyMinutes === everyMinutes);
  if (preset) return preset.label;
  if (everyMinutes % DAY === 0) return `Every ${everyMinutes / DAY} days`;
  if (everyMinutes % HOUR === 0) return `Every ${everyMinutes / HOUR} hours`;
  return `Every ${everyMinutes} minutes`;
}

/** "12 app logs · 40 request logs" from { appLogs: 12, requestLogs: 40 }. */
export function formatJobResult(result: Record<string, number> | null): string | null {
  if (!result) return null;
  const parts = Object.entries(result).map(([name, count]) => {
    const words = name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
    return `${count} ${words}`;
  });
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** "Scheduled", or "Run by admin@school.edu". */
export function runTriggerLabel(run: Pick<JobRunDto, 'trigger' | 'triggeredByEmail'>): string {
  if (run.trigger === 'SCHEDULED') return 'Scheduled';
  return run.triggeredByEmail ? `Run by ${run.triggeredByEmail}` : 'Run by hand';
}

/** The first line of a run's error, for the runs table. */
export function errorSummary(error: string | null): string | null {
  return error?.split('\n')[0] ?? null;
}

/** "in 3h 12m", "in a moment" once overdue (the server checks once a minute). */
export function formatUntil(iso: string, nowMs: number): string {
  const ms = new Date(iso).getTime() - nowMs;
  if (ms <= 0) return 'in a moment';
  return `in ${formatDuration(ms)}`;
}

/** A page elsewhere in the app that controls something a job uses, e.g. log retention. */
export interface JobRelatedLink {
  href: string;
  label: string;
}
