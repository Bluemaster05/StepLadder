import type { EntityManager } from '@mikro-orm/postgresql';
import type { Assignment } from '../assignments/entities/assignment.entity';
import { StepProgressionModeEnum } from './enums/stepProgressionMode.enum';
import { Solution } from '../submissions/entities/solution.entity';
import { Step } from './entities/step.entity';
import { isSolutionComplete } from './step-completion.rule';

/**
 * The steps a student can't open yet: in an assignment done in order, every one after the
 * first they haven't finished. Drafts don't count, since students don't see them.
 */
export async function lockedStepIds(
  em: EntityManager,
  userId: number,
  assignment: Pick<Assignment, 'id' | 'stepProgressionMode'>,
): Promise<Set<number>> {
  if (assignment.stepProgressionMode !== StepProgressionModeEnum.SEQUENTIAL) {
    return new Set();
  }
  const steps = await em.find(
    Step,
    { assignment: { id: assignment.id }, isDraft: false },
    { orderBy: { order: 'ASC' } },
  );
  const solutions = await em.find(
    Solution,
    { step: { $in: steps.map((step) => step.id) }, user: { id: userId } },
    { populate: ['submissions'] },
  );
  const byStep = new Map(solutions.map((s) => [s.step.id, s]));
  // Each step needs its passing score or every attempt used (see meetsStepRequirement)
  const firstOpen = steps.findIndex(
    (step) => !isSolutionComplete(step, byStep.get(step.id)),
  );
  return firstOpen === -1
    ? new Set()
    : new Set(steps.slice(firstOpen + 1).map((step) => step.id));
}
