import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { Solution } from './entities/solution.entity';
import { isSolutionComplete } from '../steps/step-completion.rule';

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
    // Passing score or every attempt used; see meetsStepRequirement
    const isComplete = isSolutionComplete(
      populatedSolution.step,
      populatedSolution,
    );

    if (isComplete !== solution.isComplete) {
      solution.isComplete = isComplete;
      await em.flush();
    }

    return isComplete;
  }
}
