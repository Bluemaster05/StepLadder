import { UnrecoverableError } from 'bullmq';
import { describe, it, expect } from 'vitest';
import {
  GradingError,
  StaleGradingJobError,
  toGradingErrorReason,
} from './gradingError';

describe('gradingError', () => {
  describe('StaleGradingJobError', () => {
    it('is an UnrecoverableError so BullMQ does not retry it', () => {
      const err = new StaleGradingJobError('stale job');
      expect(err).toBeInstanceOf(UnrecoverableError);
      expect(err).toBeInstanceOf(Error);
      expect(err.name).toBe('StaleGradingJobError');
      expect(err.message).toBe('stale job');
    });
  });

  describe('GradingError', () => {
    it('keeps its message and name', () => {
      const err = new GradingError('Grader exited with code 1');
      expect(err).toBeInstanceOf(Error);
      expect(err.name).toBe('GradingError');
      expect(err.message).toBe('Grader exited with code 1');
      expect(err.cause).toBeUndefined();
    });

    it('keeps the cause when given one', () => {
      const cause = new Error('ENOENT');
      const err = new GradingError('Could not prepare', { cause });
      expect(err.cause).toBe(cause);
    });
  });

  describe('toGradingErrorReason', () => {
    it('returns the message of a GradingError', () => {
      expect(toGradingErrorReason(new GradingError('safe message'))).toBe(
        'safe message',
      );
    });

    it.each([
      ['a plain Error', new Error('secret internal detail')],
      ['a StaleGradingJobError', new StaleGradingJobError('stale')],
      ['a string', 'oops'],
      ['undefined', undefined],
      ['an object', { message: 'not an error' }],
    ])('returns a generic reason for %s', (_label, err) => {
      expect(toGradingErrorReason(err)).toBe(
        'An unexpected error occurred while grading',
      );
    });
  });
});
