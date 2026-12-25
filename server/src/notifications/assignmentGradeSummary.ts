import { GradingTypeEnum } from '../grading-type/enums/gradingType.enum';
import type { Step } from '../steps/entities/step.entity';
import { stepGrade } from '../steps/step-grade.rule';
import { isSolutionComplete } from '../steps/step-completion.rule';
import type { Solution } from '../submissions/entities/solution.entity';
import type { Submission } from '../submissions/entities/submission.entity';
import { GradingStatusEnum } from '../submissions/enums/gradingStatus.enum';

type SummaryStep = Pick<
  Step,
  | 'id'
  | 'title'
  | 'order'
  | 'points'
  | 'gradePolicy'
  | 'completionCriterion'
  | 'min_score'
  | 'max_attempts'
  | 'unlockedAttempts'
> & { gradingType: { type: GradingTypeEnum } };

type SummarySolution = Pick<
  Solution,
  'attempts' | 'isComplete' | 'gradeOverride'
> & {
  submissions: Iterable<
    Pick<Submission, 'id' | 'grade' | 'status' | 'createdAt'>
  >;
};

export interface AssignmentGradeSummary {
  grade: number;
  points: number;
  steps: { title: string; grade: number | null; points: number }[];
}

/**
 * Whether nothing on the step is left to grade: the teacher set its grade, or the student's
 * newest attempt is graded. Newer work that is waiting, or whose grading failed, still needs
 * a grade. Steps that take no submissions have nothing to grade.
 */
function isGraded(
  step: SummaryStep,
  solution: SummarySolution | undefined,
): boolean {
  if (solution?.gradeOverride != null) return true;
  const newest = [...(solution?.submissions ?? [])].sort(
    (a, b) =>
      (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0) ||
      b.id - a.id,
  )[0];
  if (!newest) return step.gradingType.type === GradingTypeEnum.NONE;
  return newest.status === GradingStatusEnum.GRADED;
}

/**
 * A student's grades on an assignment once every step has one, or null while any step is
 * still to be done or graded. Graded doesn't mean passed: a step they scored low on counts.
 */
export function assignmentGradeSummary(
  steps: readonly SummaryStep[],
  solutionByStep: ReadonlyMap<number, SummarySolution>,
): AssignmentGradeSummary | null {
  if (steps.length === 0) return null;
  if (!steps.every((step) => isGraded(step, solutionByStep.get(step.id)))) {
    return null;
  }
  const graded = steps.map((step) => {
    const solution = solutionByStep.get(step.id);
    return {
      title: step.title || `Step ${step.order}`,
      grade: stepGrade(
        step,
        solution,
        [...(solution?.submissions ?? [])],
        isSolutionComplete(step, solution),
      ).grade,
      points: step.points,
    };
  });
  return {
    grade: graded.reduce((sum, step) => sum + (step.grade ?? 0), 0),
    points: graded.reduce((sum, step) => sum + step.points, 0),
    steps: graded,
  };
}
