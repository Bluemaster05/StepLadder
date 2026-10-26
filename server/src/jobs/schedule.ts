import { CronTime, validateCronExpression } from 'cron';

const MINUTE_MS = 60 * 1000;
// No schedule may run a job more often than this
export const MIN_EVERY_MINUTES = 15;
export const MAX_EVERY_MINUTES = 30 * 24 * 60;
// How many upcoming runs of a cron schedule are checked against MIN_EVERY_MINUTES
const CRON_GAP_CHECKS = 50;

/** When a job runs: every `everyMinutes`, or at the times a cron expression names when `cron` is set. */
export interface JobSchedule {
  everyMinutes: number;
  cron?: string | null;
  // IANA timezone the cron expression's times are in
  timezone?: string | null;
}

/** The first time the schedule runs after `from`. */
export function nextRunAfter(schedule: JobSchedule, from: Date): Date {
  if (!schedule.cron) {
    return new Date(from.getTime() + schedule.everyMinutes * MINUTE_MS);
  }
  const timezone = schedule.timezone ?? 'UTC';
  return new CronTime(schedule.cron, timezone)
    .getNextDateFrom(from, timezone)
    .toJSDate();
}

/** The schedule's next `count` runs, starting from `first`. */
export function upcomingRuns(
  schedule: JobSchedule,
  first: Date,
  count: number,
): Date[] {
  const runs = [first];
  while (runs.length < count) {
    runs.push(nextRunAfter(schedule, runs[runs.length - 1]));
  }
  return runs;
}

function isTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

/** Why a cron schedule can't be used, or null when it can. */
export function cronScheduleError(
  cron: string,
  timezone: string,
  now = new Date(),
): string | null {
  // Jobs are checked once a minute, so a seconds field would be misleading
  if (cron.trim().split(/\s+/).length !== 5) {
    return 'Use 5 fields: minute, hour, day of month, month and day of week, e.g. "0 15 * * *".';
  }
  const { valid, error } = validateCronExpression(cron);
  if (!valid) {
    return `That cron expression isn't valid: ${error?.message ?? 'unknown error'}.`;
  }
  if (!isTimezone(timezone)) return `"${timezone}" isn't a timezone.`;

  let runs: Date[];
  try {
    runs = upcomingRuns(
      { everyMinutes: 0, cron, timezone },
      nextRunAfter({ everyMinutes: 0, cron, timezone }, now),
      CRON_GAP_CHECKS,
    );
  } catch {
    return 'That cron expression never runs.';
  }
  for (let i = 1; i < runs.length; i++) {
    if (
      runs[i].getTime() - runs[i - 1].getTime() <
      MIN_EVERY_MINUTES * MINUTE_MS
    ) {
      return `Jobs can run at most every ${MIN_EVERY_MINUTES} minutes.`;
    }
  }
  return null;
}
