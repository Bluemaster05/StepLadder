import { describe, expect, it } from 'vitest';
import { formatQueuePosition, formatStatusDuration, gradingStatusLabel, type GradingTimeline } from './types';

describe('formatQueuePosition', () => {
  it('names each place in the queue', () => {
    const labels = [1, 2, 3, 4, 11, 12, 13, 21, 102].map(formatQueuePosition);
    expect(labels).toEqual([
      'Next in queue',
      '2nd in queue',
      '3rd in queue',
      '4th in queue',
      '11th in queue',
      '12th in queue',
      '13th in queue',
      '21st in queue',
      '102nd in queue',
    ]);
  });

  it('is null when the position is not known', () => {
    expect(formatQueuePosition(null)).toBeNull();
    expect(formatQueuePosition(undefined)).toBeNull();
  });
});

describe('formatStatusDuration', () => {
  const queued: GradingTimeline = {
    status: 'QUEUED',
    errorReason: null,
    submittedAt: '2026-01-01T00:00:00Z',
    queuedAt: '2026-01-01T00:00:00Z',
    startedAt: null,
    finishedAt: null,
    queuePosition: 3,
    isOnHold: false,
  };
  const nowMs = new Date('2026-01-01T00:00:12Z').getTime();

  it('shows no timer for a submission on hold', () => {
    const held = { ...queued, isOnHold: true };
    expect(formatStatusDuration(held, nowMs)).toBeNull();
    expect(gradingStatusLabel(held, nowMs)).toBe('Grading on hold');
  });

  it('shows the place in the queue before the wait', () => {
    expect(formatStatusDuration(queued, nowMs)).toBe('3rd in queue · waiting 12s');
  });

  it('shows only the wait until the position is known', () => {
    expect(formatStatusDuration({ ...queued, queuePosition: null }, nowMs)).toBe('waiting 12s');
  });
});
