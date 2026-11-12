import { UnrecoverableError } from 'bullmq';
import { describe, it, expect } from 'vitest';
import { toGradingErrorReason } from '@stepladder/grading-core';
import { StaleGradingJobError } from './staleGradingJobError';

describe('StaleGradingJobError', () => {
  it('is an UnrecoverableError so BullMQ does not retry it', () => {
    const err = new StaleGradingJobError('stale job');
    expect(err).toBeInstanceOf(UnrecoverableError);
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('StaleGradingJobError');
    expect(err.message).toBe('stale job');
  });

  it('gets the generic grading error reason', () => {
    expect(toGradingErrorReason(new StaleGradingJobError('stale'))).toBe(
      'An unexpected error occurred while grading',
    );
  });
});
