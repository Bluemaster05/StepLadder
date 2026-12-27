import type { Step } from '../steps/entities/step.entity';

const MS_PER_MINUTE = 60_000;

/**
 * When a student who last submitted at `lastSubmittedAt` may submit again, or null if now.
 * Staff can reset the cooldown, which lets go of every submission made before that.
 */
export function cooldownEndsAt(
  step: Pick<Step, 'resubmitCooldownMinutes'>,
  lastSubmittedAt: Date | null | undefined,
  now: Date,
  resetAt?: Date | null,
): Date | null {
  if (!step.resubmitCooldownMinutes || !lastSubmittedAt) return null;
  if (resetAt && resetAt >= lastSubmittedAt) return null;
  const endsAt = new Date(
    lastSubmittedAt.getTime() + step.resubmitCooldownMinutes * MS_PER_MINUTE,
  );
  return endsAt > now ? endsAt : null;
}

/** When a submission made at `now` joins the grading queue. */
export function gradingStartsAt(
  step: Pick<Step, 'gradingDelayMinutes'>,
  now: Date,
): Date {
  return new Date(
    now.getTime() + (step.gradingDelayMinutes ?? 0) * MS_PER_MINUTE,
  );
}

/** "1 minute", "2 hours 5 minutes", "1 day 3 hours". Rounded up to the minute. */
export function formatWait(ms: number): string {
  const totalMinutes = Math.max(1, Math.ceil(ms / MS_PER_MINUTE));
  const parts: [number, string][] = [
    [Math.floor(totalMinutes / (24 * 60)), 'day'],
    [Math.floor(totalMinutes / 60) % 24, 'hour'],
    [totalMinutes % 60, 'minute'],
  ];
  return parts
    .filter(([count]) => count > 0)
    .map(([count, unit]) => `${count} ${unit}${count === 1 ? '' : 's'}`)
    .join(' ');
}
