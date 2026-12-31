import type { EntityManager } from '@mikro-orm/postgresql';
import { StepGraderStateEnum } from '../grader-configs/enums/stepGraderState.enum';
import { stepGraderState } from '../grader-configs/graderCheck';
import {
  getPlatformSettings,
  getSystemDefaultConfig,
} from '../grader-configs/graderConfigStore';
import { gradingFileSha256 } from '../grader-images/graderImageRows';
import { Step } from './entities/step.entity';

/**
 * How each step's grader stands with the grader check, by step id. A step with no
 * grader counts as not checked, so callers leave those out.
 */
export async function graderStatesOf(
  em: EntityManager,
  stepIds: number[],
): Promise<Map<number, StepGraderStateEnum>> {
  const states = new Map<number, StepGraderStateEnum>();
  if (stepIds.length === 0) return states;
  // A fork, so the configs loaded here don't end up in the caller's step responses
  const fork = em.fork();
  const steps = await fork.find(
    Step,
    { id: { $in: stepIds } },
    { populate: ['graderConfig'] },
  );
  for (const step of steps) {
    // Most steps, so the rest isn't looked up for them
    if (!step.graderCheck && !step.singleContainer) {
      states.set(step.id, StepGraderStateEnum.NOT_CHECKED);
      continue;
    }
    states.set(
      step.id,
      await stepGraderState(
        step,
        step.graderConfig ?? (await getSystemDefaultConfig(fork)),
        await getPlatformSettings(fork),
        // A zip that is gone from disk can't be graded with either way
        () =>
          step.gradingFileSha256
            ? Promise.resolve(step.gradingFileSha256)
            : gradingFileSha256(step.gradingFileName ?? '').catch(() => ''),
      ),
    );
  }
  return states;
}
