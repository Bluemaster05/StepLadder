import { describe, expect, it } from 'vitest';
import {
  cooldownEndsAt,
  formatWait,
  gradingStartsAt,
} from './submission-timing.rule';

const now = new Date('2026-01-01T12:00:00Z');
const at = (time: string) => new Date(`2026-01-01T${time}Z`);

describe('cooldownEndsAt', () => {
  const step = { resubmitCooldownMinutes: 30 };

  it('counts from the last submission', () => {
    expect(cooldownEndsAt(step, at('11:45:00'), now)).toEqual(at('12:15:00'));
  });

  it('is null once it has passed, before any submission, and without a cooldown', () => {
    expect(cooldownEndsAt(step, at('11:30:00'), now)).toBeNull();
    expect(cooldownEndsAt(step, null, now)).toBeNull();
    expect(
      cooldownEndsAt({ resubmitCooldownMinutes: null }, now, now),
    ).toBeNull();
  });
});

describe('a reset cooldown', () => {
  const step = { resubmitCooldownMinutes: 30 };

  it('lets go of the submissions made before it, and no later ones', () => {
    const submitted = at('11:45:00');
    expect(cooldownEndsAt(step, submitted, now, at('11:50:00'))).toBeNull();
    expect(cooldownEndsAt(step, submitted, now, at('11:40:00'))).toEqual(
      at('12:15:00'),
    );
  });
});

describe('gradingStartsAt', () => {
  it('adds the delay, if there is one', () => {
    expect(gradingStartsAt({ gradingDelayMinutes: 10 }, now)).toEqual(
      at('12:10:00'),
    );
    expect(gradingStartsAt({ gradingDelayMinutes: null }, now)).toEqual(now);
  });
});

describe('formatWait', () => {
  it.each([
    [1, '1 minute'],
    [60_001, '2 minutes'],
    [3_600_000, '1 hour'],
    [125 * 60_000, '2 hours 5 minutes'],
    [27 * 3_600_000, '1 day 3 hours'],
  ])('writes %i ms as "%s"', (ms, text) => {
    expect(formatWait(ms)).toBe(text);
  });
});
