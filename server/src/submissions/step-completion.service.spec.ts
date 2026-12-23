import { vi, describe, it, expect, beforeEach } from 'vitest';
import { StepCompletionService } from './step-completion.service';
import { Solution } from './entities/solution.entity';
import { Step } from '../steps/entities/step.entity';
import { Submission } from './entities/submission.entity';
import { StepCompletionCriterionEnum } from '../steps/enums/stepCompletionCriterion.enum';
import {
  asEntityManager,
  createMockEntityManager,
} from '../test-utils/mock-entity-manager';

describe('StepCompletionService', () => {
  let em: ReturnType<typeof createMockEntityManager> & {
    populate: ReturnType<typeof vi.fn>;
  };
  let service: StepCompletionService;

  const solutionFor = (
    step: Partial<Step>,
    grades: (number | null)[],
    overrides: Partial<Solution> = {},
  ) =>
    Object.assign(new Solution(), {
      attempts: grades.length,
      isComplete: false,
      step: Object.assign(new Step(), { points: 10, ...step }),
      submissions: grades.map((grade) =>
        Object.assign(new Submission(), { grade }),
      ),
      ...overrides,
    });

  beforeEach(() => {
    em = Object.assign(createMockEntityManager(), {
      populate: vi.fn((entity: unknown) => Promise.resolve(entity)),
    });
    service = new StepCompletionService(asEntityManager(em));
  });

  describe('MANUAL_CHECKOFF', () => {
    const step = {
      completionCriterion: StepCompletionCriterionEnum.MANUAL_CHECKOFF,
    };

    it('is complete once any submission has a grade', async () => {
      const solution = solutionFor(step, [null, 0]);
      await expect(service.evaluateStepCompletion(solution)).resolves.toBe(
        true,
      );
      expect(solution.isComplete).toBe(true);
      expect(em.flush).toHaveBeenCalled();
    });

    it('is not complete while every submission is ungraded', async () => {
      const solution = solutionFor(step, [null]);
      await expect(service.evaluateStepCompletion(solution)).resolves.toBe(
        false,
      );
      // Nothing changed, so nothing is written
      expect(em.flush).not.toHaveBeenCalled();
    });
  });

  describe('FULL_POINTS', () => {
    const step = {
      completionCriterion: StepCompletionCriterionEnum.FULL_POINTS,
    };

    it('needs a submission with full points', async () => {
      await expect(
        service.evaluateStepCompletion(solutionFor(step, [9, null])),
      ).resolves.toBe(false);
      await expect(
        service.evaluateStepCompletion(solutionFor(step, [9, 10])),
      ).resolves.toBe(true);
    });

    it('marks a step incomplete again when the full-points grade is gone', async () => {
      const solution = solutionFor(step, [5], { isComplete: true });
      await expect(service.evaluateStepCompletion(solution)).resolves.toBe(
        false,
      );
      expect(solution.isComplete).toBe(false);
      expect(em.flush).toHaveBeenCalled();
    });
  });

  describe('ATTEMPT_THRESHOLD', () => {
    const criterion = StepCompletionCriterionEnum.ATTEMPT_THRESHOLD;

    it('is complete once attempts reach the threshold, graded or not', async () => {
      const step = { completionCriterion: criterion, unlockedAttempts: 2 };
      await expect(
        service.evaluateStepCompletion(solutionFor(step, [null])),
      ).resolves.toBe(false);
      await expect(
        service.evaluateStepCompletion(solutionFor(step, [null, null])),
      ).resolves.toBe(true);
    });

    it('is never complete without a threshold', async () => {
      const step = {
        completionCriterion: criterion,
        unlockedAttempts: undefined,
      };
      await expect(
        service.evaluateStepCompletion(solutionFor(step, [10, 10, 10])),
      ).resolves.toBe(false);
    });
  });

  describe('passing score or every attempt used', () => {
    const step = {
      completionCriterion: StepCompletionCriterionEnum.MANUAL_CHECKOFF,
      min_score: 7,
      max_attempts: 3,
    };

    it('is not complete below the passing score while attempts remain', async () => {
      await expect(
        service.evaluateStepCompletion(solutionFor(step, [5, 6])),
      ).resolves.toBe(false);
    });

    it('is complete once a grade reaches the passing score', async () => {
      await expect(
        service.evaluateStepCompletion(solutionFor(step, [5, 7])),
      ).resolves.toBe(true);
    });

    it('is complete once every attempt is used, even below the passing score', async () => {
      await expect(
        service.evaluateStepCompletion(solutionFor(step, [1, 2, null])),
      ).resolves.toBe(true);
    });
  });

  it('leaves the solution alone when the step has no criterion', async () => {
    const solution = solutionFor({ completionCriterion: undefined }, [10], {
      isComplete: true,
    });
    await expect(service.evaluateStepCompletion(solution)).resolves.toBe(true);
    expect(em.flush).not.toHaveBeenCalled();
  });

  it('uses the EntityManager it is given, as the worker process does', async () => {
    const workerEm = Object.assign(createMockEntityManager(), {
      populate: vi.fn((entity: unknown) => Promise.resolve(entity)),
    });
    const solution = solutionFor(
      { completionCriterion: StepCompletionCriterionEnum.FULL_POINTS },
      [10],
    );

    await service.evaluateStepCompletion(solution, asEntityManager(workerEm));

    expect(workerEm.populate).toHaveBeenCalledWith(solution, [
      'step',
      'submissions',
    ]);
    expect(workerEm.flush).toHaveBeenCalled();
    expect(em.flush).not.toHaveBeenCalled();
  });
});
