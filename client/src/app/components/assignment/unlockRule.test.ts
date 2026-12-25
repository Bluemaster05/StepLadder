import { describe, expect, it } from 'vitest';
import { ok } from '@/test/api';
import { unlockRule, type StepDisplayItem } from './types';

const step = (fields: object) =>
  ok<StepDisplayItem>({
    order: 2,
    points: 10,
    submissionType: { type: 'FileUpload' },
    gradingType: { type: 'AUTOGRADE' },
    ...fields,
  }).data;

describe('unlockRule', () => {
  it('asks for the passing score, or full marks when that finishes the step', () => {
    expect(unlockRule(step({ min_score: 8 }))).toBe('Score at least 8/10 on Step 2 to unlock');
    expect(unlockRule(step({ completionCriterion: 'FULL_POINTS' }))).toBe('Score at least 10/10 on Step 2 to unlock');
  });

  it('adds using every attempt when attempts are limited', () => {
    expect(unlockRule(step({ min_score: 8, max_attempts: 13 }))).toBe(
      'Score at least 8/10 on Step 2 or use all 13 attempts to unlock'
    );
    expect(unlockRule(step({ min_score: 8, max_attempts: 1 }))).toBe(
      'Score at least 8/10 on Step 2 or use your only attempt to unlock'
    );
    expect(
      unlockRule(
        step({
          min_score: 8,
          max_attempts: 1,
          attemptOverride: { extraAttempts: 2, baseMaxAttempts: 1, effectiveMaxAttempts: 3, overriddenBy: null, overriddenAt: null },
        })
      )
    ).toBe('Score at least 8/10 on Step 2 or use all 3 attempts to unlock');
  });

  it('asks for a grade on a checkoff, and only completion on a step with nothing to submit', () => {
    expect(unlockRule(step({ completionCriterion: 'MANUAL_CHECKOFF', gradingType: { type: 'CHECKOFF' } }))).toBe(
      'Receive a grade on Step 2 to unlock'
    );
    expect(unlockRule(step({ submissionType: { type: 'None' }, max_attempts: 3 }))).toBe('Complete Step 2 to unlock');
  });
});
