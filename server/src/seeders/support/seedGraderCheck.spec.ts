import { StepGraderStateEnum } from '../../grader-configs/enums/stepGraderState.enum';
import { stepGraderState } from '../../grader-configs/graderCheck';
import { DEFAULT_PLATFORM_LIMITS } from '../../grader-configs/graderConfigDefaults';
import { SEED_GRADER_CONFIGS } from './fixtures';
import { seedGraderCheck } from './seedGraderCheck';

describe('seedGraderCheck', () => {
  it.each(Object.entries(SEED_GRADER_CONFIGS))(
    'makes a step with the %s config ready, until its grader changes',
    async (_key, settings) => {
      const check = seedGraderCheck({
        graderZip: Buffer.from('zip'),
        graderFileName: 'seed-1.zip',
        buildCommand: 'make',
        settings,
        checkedAt: new Date(),
      });
      const state = (buildCommand: string, sha256 = check.graderSha256) =>
        stepGraderState(
          { graderCheck: check, buildCommand },
          settings,
          DEFAULT_PLATFORM_LIMITS,
          () => Promise.resolve(sha256),
        );
      expect(await state('make')).toBe(StepGraderStateEnum.READY);
      expect(await state('make all')).toBe(StepGraderStateEnum.WAITING);
      expect(await state('make', 'other')).toBe(StepGraderStateEnum.WAITING);
    },
  );
});
