import type { StepAttemptItem, StepDisplayItem } from './types';

const MS_PER_MINUTE = 60_000;

/** Longest resubmission cooldown and grading delay, 7 days (matches the server). */
export const MAX_STEP_WAIT_MINUTES = 7 * 24 * 60;

/** "1 minute", "1 hour 30 minutes", "2 days". */
export function formatMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const parts: [number, string][] = [
    [Math.floor(total / (24 * 60)), 'day'],
    [Math.floor(total / 60) % 24, 'hour'],
    [total % 60, 'minute'],
  ];
  return (
    parts
      .filter(([count]) => count > 0)
      .map(([count, unit]) => `${count} ${unit}${count === 1 ? '' : 's'}`)
      .join(' ') || '0 minutes'
  );
}

/** When the step's cooldown after `latest` ends, in ms since epoch. Null when there is none. */
export function cooldownEndsAt(
  step: Pick<StepDisplayItem, 'resubmitCooldownMinutes'>,
  latest: Pick<StepAttemptItem, 'submittedAt'> | null
): number | null {
  if (!step.resubmitCooldownMinutes || !latest) return null;
  return new Date(latest.submittedAt).getTime() + step.resubmitCooldownMinutes * MS_PER_MINUTE;
}
