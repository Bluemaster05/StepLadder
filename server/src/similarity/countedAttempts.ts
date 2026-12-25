import type { EntityManager } from '@mikro-orm/postgresql';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { StepGradePolicyEnum } from '../steps/enums/stepGradePolicy.enum';

const NEWEST = 's."created_at" desc, s."id" desc';
const ORDER: Record<StepGradePolicyEnum, string> = {
  // The same choice as keptGrade: of equal grades, the first one stays
  [StepGradePolicyEnum.HIGHEST]: `s."grade" desc nulls last,
    case when s."grade" is not null then s."id" end, ${NEWEST}`,
  [StepGradePolicyEnum.LATEST]: `(s."grade" is null), ${NEWEST}`,
};

/**
 * The attempt compared for each student now in the course, by solution id: the one whose
 * grade counts, or the latest while none is graded. Teachers and TAs trying a step out are
 * left out. `solutionIds` looks at only those.
 */
export async function countedAttempts(
  em: EntityManager,
  step: { id: number; gradePolicy: StepGradePolicyEnum },
  solutionIds?: number[],
): Promise<Map<number, number>> {
  const only = solutionIds
    ? `and sol."id" in (${solutionIds.map(() => '?').join(', ')})`
    : '';
  const rows = await em.execute<
    { solution_id: number; submission_id: number }[]
  >(
    `select sol."id" as "solution_id", counted."id" as "submission_id"
    from "solution" sol
    join "step" st on st."id" = sol."step_id"
    join "assignment" a on a."id" = st."assignment_id"
    join "course_membership" m on m."course_id" = a."course_id"
      and m."user_id" = sol."user_id" and m."role" = ?
    join lateral (
      select s."id" from "submission" s where s."solution_id" = sol."id"
      order by ${ORDER[step.gradePolicy]} limit 1
    ) counted on true
    where sol."step_id" = ? ${only} order by sol."id"`,
    [CourseMembershipRole.STUDENT, step.id, ...(solutionIds ?? [])],
  );
  return new Map(rows.map((row) => [row.solution_id, row.submission_id]));
}
