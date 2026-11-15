import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { Solution } from './entities/solution.entity';
import { meetsStepRequirement } from '../steps/step-completion.rule';

/**
 * Decides whether a student's step is complete. Only needs the database, so both the API
 * (manual grading, check-off) and the grading worker process (autograding) can use it.
 */
@Injectable()
export class StepCompletionService {
  constructor(private readonly em: EntityManager) {}

  /**
   * Evaluate whether a step is complete (passing score reached, every attempt used, or
   * the step's completion criterion met) and store the result on Solution.isComplete.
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

    if (!stepEntity.completionCriterion) {
      return solution.isComplete;
    }

    const grades = [...populatedSolution.submissions]
      .map((s) => s.grade)
      .filter((g): g is number => g !== null && g !== undefined);
    // Passing score or every attempt used; see meetsStepRequirement
    const isComplete = meetsStepRequirement(
      stepEntity,
      solution.attempts ?? 0,
      grades,
    );

    if (isComplete !== solution.isComplete) {
      solution.isComplete = isComplete;
      await em.flush();
    }

    return isComplete;
  }
}
