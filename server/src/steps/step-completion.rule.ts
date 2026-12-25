import type { Step } from './entities/step.entity';
import type { Solution } from '../submissions/entities/solution.entity';
import type { Submission } from '../submissions/entities/submission.entity';
import { StepCompletionCriterionEnum } from './enums/stepCompletionCriterion.enum';

type StepRuleFields = Pick<
  Step,
  | 'completionCriterion'
  | 'points'
  | 'min_score'
  | 'max_attempts'
  | 'unlockedAttempts'
>;

/**
 * Total attempts allowed for one student on a step: the step's limit plus any extra
 * attempts the teacher granted, or null when the step allows unlimited attempts.
 */
export function effectiveMaxAttempts(
  step: Pick<Step, 'max_attempts'>,
  solution?: Pick<Solution, 'extraAttempts'> | null,
): number | null {
  if (step.max_attempts == null) return null;
  const extra = solution?.extraAttempts ?? 0;
  return step.max_attempts + Math.max(0, extra);
}

/**
 * The one rule for whether a student has finished a step, which in a sequential
 * assignment also unlocks the next step. A step is finished when the student:
 * - has used every attempt (when the step limits attempts, including any extra attempts
 *   granted to this student), or
 * - has met the step's completion criterion and, when one is set, reached its passing
 *   score (min_score). The passing score adds to the criterion; it never replaces it.
 *
 * Steps without a criterion are left to whatever marked them complete (e.g. "mark complete").
 */
export function meetsStepRequirement(
  step: StepRuleFields,
  attempts: number,
  grades: readonly number[],
  extraAttempts = 0,
): boolean {
  const maxAttempts = effectiveMaxAttempts(step, { extraAttempts });
  if (maxAttempts != null && attempts >= maxAttempts) {
    return true;
  }

  if (step.min_score != null && step.min_score > 0) {
    const passingScore = step.min_score;
    if (!grades.some((g) => g >= passingScore)) {
      return false;
    }
  }

  return meetsCriterion(step, attempts, grades);
}

function meetsCriterion(
  step: StepRuleFields,
  attempts: number,
  grades: readonly number[],
): boolean {
  switch (step.completionCriterion) {
    case StepCompletionCriterionEnum.MANUAL_CHECKOFF:
      return grades.length > 0;
    case StepCompletionCriterionEnum.FULL_POINTS:
      return grades.some((g) => g === step.points);
    case StepCompletionCriterionEnum.ATTEMPT_THRESHOLD:
      return step.unlockedAttempts != null && attempts >= step.unlockedAttempts;
    default:
      return false;
  }
}

type SolutionRuleFields = Pick<
  Solution,
  'attempts' | 'isComplete' | 'gradeOverride' | 'extraAttempts'
> & {
  submissions: Iterable<Pick<Submission, 'grade'>>;
};

/**
 * The grades that count toward finishing a step: every graded submission's, so a student who
 * passed stays past the step whichever grade it keeps. A teacher's override replaces them all.
 * The submissions must be loaded.
 */
export function gradesOf(
  solution: Pick<SolutionRuleFields, 'submissions' | 'gradeOverride'>,
): number[] {
  if (solution.gradeOverride != null) return [solution.gradeOverride];
  return [...solution.submissions]
    .map((s) => s.grade)
    .filter((g): g is number => g !== null && g !== undefined);
}

/**
 * Whether a solution counts as complete, checked against its attempts and grades so
 * rows saved under older rules read correctly. A solution with no submissions keeps its
 * stored flag, since "mark complete" on a no-submission step sets it directly.
 * The solution's submissions must be loaded.
 */
export function isSolutionComplete(
  step: StepRuleFields,
  solution: SolutionRuleFields | undefined | null,
): boolean {
  if (!solution) return false;
  if (!step.completionCriterion || [...solution.submissions].length === 0) {
    return solution.isComplete;
  }
  return meetsStepRequirement(
    step,
    solution.attempts ?? 0,
    gradesOf(solution),
    solution.extraAttempts ?? 0,
  );
}
