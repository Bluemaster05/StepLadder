import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { Solution } from './entities/solution.entity';
import { StepCompletionCriterionEnum } from '../steps/enums/stepCompletionCriterion.enum';

/**
 * Decides whether a student's step is complete. Only needs the database, so both the API
 * (manual grading, check-off) and the grading worker process (autograding) can use it.
 */
@Injectable()
export class StepCompletionService {
  constructor(private readonly em: EntityManager) {}

  /**
   * Evaluate whether a step is complete based on its completion criterion.
   * Updates the Solution.isComplete field if the criterion is met.
   */
  async evaluateStepCompletion(
    solution: Solution,
    em: EntityManager = this.em,
  ): Promise<boolean> {
    const populatedSolution = await em.populate(solution, [
      'step',
      'submissions',
    ]);
    const stepEntity = populatedSolution.step;
    const criterion = stepEntity.completionCriterion;
    const unlockedAttempts = stepEntity.unlockedAttempts;

    if (!criterion) {
      return solution.isComplete;
    }

    let isComplete = false;

    switch (criterion) {
      case StepCompletionCriterionEnum.MANUAL_CHECKOFF:
        // Complete if at least one submission has been graded (any TA/teacher grade marks it complete)
        isComplete = [...populatedSolution.submissions].some(
          (s) => s.grade !== null && s.grade !== undefined,
        );
        break;

      case StepCompletionCriterionEnum.FULL_POINTS:
        // Complete if at least one submission has full points (includes auto-grade)
        isComplete = [...populatedSolution.submissions].some(
          (s) =>
            s.grade !== null &&
            s.grade !== undefined &&
            s.grade === stepEntity.points,
        );
        break;

      case StepCompletionCriterionEnum.ATTEMPT_THRESHOLD:
        // Complete if attempts reach the threshold
        if (unlockedAttempts !== null && unlockedAttempts !== undefined) {
          isComplete = solution.attempts >= unlockedAttempts;
        }
        break;
    }

    if (isComplete !== solution.isComplete) {
      solution.isComplete = isComplete;
      await em.flush();
    }

    return isComplete;
  }
}
