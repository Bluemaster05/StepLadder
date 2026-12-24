import type {
  JobRunDto,
  JobRunStatus,
  JobRunTrigger,
  PlatformJobDto,
} from '@/lib/api/admin-jobs.api';
import cronstrue from 'cronstrue';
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

/** "At 03:00 PM" for "0 15 * * *"; null when cronstrue can't read it. */
export function describeCron(cron: string): string | null {
  try {
    return cronstrue.toString(cron, { throwExceptionOnParseError: true });
  } catch {
    return null;
  }
}

/** The job's schedule in words, e.g. "Every 6 hours" or "At 03:00 PM (America/Chicago)". */
export function jobScheduleLabel(job: Pick<PlatformJobDto, 'everyMinutes' | 'cron' | 'timezone'>) {
  if (!job.cron) return scheduleLabel(job.everyMinutes);
  const words = describeCron(job.cron) ?? job.cron;
  return job.timezone ? `${words} (${job.timezone})` : words;
}

/** Common cron schedules, offered as one-click starting points. */
export const CRON_PRESETS: { cron: string; label: string }[] = [
  { cron: '0 15 * * *', label: 'Every day at 3 PM' },
  { cron: '0 3 * * *', label: 'Every night at 3 AM' },
  { cron: '0 9 * * 1-5', label: 'Weekdays at 9 AM' },
  { cron: '0 0 * * 0', label: 'Sundays at midnight' },
  { cron: '0 0 1 * *', label: 'First of the month' },
];

/** The browser's timezone, the default for a new cron schedule. */
export function browserTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

/** Every timezone the browser knows, with `current` included even if it doesn't. */
export function timezoneOptions(current: string): string[] {
  const zones = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  return zones.includes(current) ? zones : [current, ...zones];
}

/** A cron schedule being edited, before it's saved. */
export interface CronDraft {
  cron: string;
  timezone: string;
}

/** Results whose key doesn't read as "<count> <words>" */
const JOB_RESULT_UNITS: Record<string, string> = {
  megabytes: 'MB',
  removedMb: 'MB removed',
};

/** "12 app logs · 40 request logs" from { appLogs: 12, requestLogs: 40 }. */
export function formatJobResult(result: Record<string, number> | null): string | null {
  if (!result) return null;
  const parts = Object.entries(result).map(([name, count]) => {
    const words = JOB_RESULT_UNITS[name] ?? name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
    return `${count} ${words}`;
  });
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** "Scheduled", or "Run by admin@school.edu". */
export function runTriggerLabel(run: Pick<JobRunDto, 'trigger' | 'triggeredByEmail'>): string {
  if (run.trigger === 'SCHEDULED') return 'Scheduled';
  return run.triggeredByEmail ? `Run by ${run.triggeredByEmail}` : 'Manual';
}

/** The first line of a run's error, for the runs table. */
export function errorSummary(error: string | null): string | null {
  return error?.split('\n')[0] ?? null;
}

/** "in 3h 12m", "in a moment" once overdue (the server checks once a minute). */
export function formatUntil(iso: string, nowMs: number): string {
  const ms = new Date(iso).getTime() - nowMs;
  if (ms <= 0) return 'Due now';
  return `in ${formatDuration(ms)}`;
}

/** A page elsewhere in the app that controls something a job uses, e.g. log retention. */
export interface JobRelatedLink {
  href: string;
  label: string;
}
