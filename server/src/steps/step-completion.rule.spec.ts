import { describe, it, expect } from 'vitest';
import {
  effectiveMaxAttempts,
  meetsStepRequirement,
} from './step-completion.rule';
import { StepCompletionCriterionEnum } from './enums/stepCompletionCriterion.enum';

const { MANUAL_CHECKOFF, FULL_POINTS, ATTEMPT_THRESHOLD } =
  StepCompletionCriterionEnum;

const step = (
  overrides: Parameters<typeof meetsStepRequirement>[0] | object,
) => ({
  completionCriterion: MANUAL_CHECKOFF,
  points: 10,
  min_score: undefined,
  max_attempts: undefined,
  unlockedAttempts: undefined,
  ...overrides,
});

describe('meetsStepRequirement', () => {
  describe('with a passing score', () => {
    const s = step({ min_score: 7, max_attempts: 3 });

    it('passes once any grade reaches the passing score', () => {
      expect(meetsStepRequirement(s, 2, [4, 7])).toBe(true);
    });

    it('does not pass below the passing score while attempts remain', () => {
      expect(meetsStepRequirement(s, 2, [4, 6])).toBe(false);
    });

    it('passes once every attempt is used, whatever the grades', () => {
      expect(meetsStepRequirement(s, 3, [2, 3, 4])).toBe(true);
    });

    it('passes on the last attempt before it is graded', () => {
      expect(meetsStepRequirement(s, 3, [2, 3])).toBe(true);
    });

    it('still needs a full-points criterion met', () => {
      const s = step({ completionCriterion: FULL_POINTS, min_score: 7 });
      expect(meetsStepRequirement(s, 1, [8])).toBe(false);
      expect(meetsStepRequirement(s, 2, [8, 10])).toBe(true);
    });

    it('still needs an attempt threshold met', () => {
      const s = step({
        completionCriterion: ATTEMPT_THRESHOLD,
        unlockedAttempts: 3,
        min_score: 7,
      });
      expect(meetsStepRequirement(s, 1, [9])).toBe(false);
      expect(meetsStepRequirement(s, 3, [9])).toBe(true);
      expect(meetsStepRequirement(s, 3, [5])).toBe(false);
    });

    it('never passes on attempts alone without an attempt limit', () => {
      expect(meetsStepRequirement(step({ min_score: 7 }), 20, [1])).toBe(false);
    });

    it('counts granted extra attempts before completing on attempts alone', () => {
      expect(effectiveMaxAttempts(s, { extraAttempts: 2 })).toBe(5);
      expect(effectiveMaxAttempts(step({}), { extraAttempts: 2 })).toBeNull();
      // 3 attempts used would finish the base limit, but +2 extra keeps it open
      expect(meetsStepRequirement(s, 3, [2, 3, 4], 2)).toBe(false);
      expect(meetsStepRequirement(s, 4, [2, 3, 4, 5], 2)).toBe(false);
      // Reaching base + extra finishes the step
      expect(meetsStepRequirement(s, 5, [2, 3, 4, 5, 6], 2)).toBe(true);
      // Passing score still completes the step even with extra attempts left
      expect(meetsStepRequirement(s, 3, [2, 3, 7], 2)).toBe(true);
    });
  });

  describe('without a passing score', () => {
    it('passes a checkoff step once anything is graded', () => {
      expect(meetsStepRequirement(step({}), 1, [])).toBe(false);
      expect(meetsStepRequirement(step({}), 1, [0])).toBe(true);
    });

    it('still passes once every attempt is used', () => {
      expect(
        meetsStepRequirement(
          step({ completionCriterion: FULL_POINTS, max_attempts: 2 }),
          2,
          [5, 6],
        ),
      ).toBe(true);
    });

    it('keeps the attempt threshold criterion', () => {
      const s = step({
        completionCriterion: ATTEMPT_THRESHOLD,
        unlockedAttempts: 2,
      });
      expect(meetsStepRequirement(s, 1, [])).toBe(false);
      expect(meetsStepRequirement(s, 2, [])).toBe(true);
    });
  });
});
