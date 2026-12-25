import type { Step } from './entities/step.entity';
import type { Solution } from '../submissions/entities/solution.entity';
import type { Submission } from '../submissions/entities/submission.entity';
import { StepGradePolicyEnum } from './enums/stepGradePolicy.enum';

type PolicyFields = { gradePolicy: StepGradePolicyEnum };
type GradedFields = Pick<Submission, 'id' | 'grade' | 'createdAt'>;

function isNewer(a: GradedFields, b: GradedFields): boolean {
  const diff = (a.createdAt?.getTime() ?? 0) - (b.createdAt?.getTime() ?? 0);
  return diff !== 0 ? diff > 0 : a.id > b.id;
}

/**
 * The grade a student's attempts give them under the step's policy, or null when none is
 * graded. An attempt without a grade (waiting, or whose grading failed) never replaces an
 * earlier grade, so LATEST means the latest graded attempt.
 */
export function keptGrade(
  step: PolicyFields,
  submissions: Iterable<GradedFields>,
): number | null {
  let kept: GradedFields | null = null;
  for (const submission of submissions) {
    if (submission.grade == null) continue;
    const replaces =
      kept === null ||
      (step.gradePolicy === StepGradePolicyEnum.LATEST
        ? isNewer(submission, kept)
        : submission.grade > (kept.grade ?? 0));
    if (replaces) kept = submission;
  }
  return kept?.grade ?? null;
}

export interface StepGrade {
  /** What counts: the teacher's override when there is one. */
  grade: number | null;
  /** What the student's work earned, whether or not it was overridden. */
  original: number | null;
}

/** A student's grade on a step. A step finished without a graded attempt is worth full points. */
export function stepGrade(
  step: PolicyFields & Pick<Step, 'points'>,
  solution: Pick<Solution, 'gradeOverride'> | undefined | null,
  submissions: readonly GradedFields[],
  isComplete: boolean,
): StepGrade {
  const override = solution?.gradeOverride ?? null;
  // An override can be what completed the step, which says nothing about the work itself
  const isFinishedByWork =
    isComplete && (override === null || submissions.length === 0);
  const original =
    keptGrade(step, submissions) ??
    (isFinishedByWork ? (step.points ?? 0) : null);
  return { grade: override ?? original, original };
}
