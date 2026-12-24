import type { StepResponseDto } from '@/lib/api/steps.api';

export type StepGradePolicy = StepResponseDto['gradePolicy'];

/**
 * The attempt whose grade a step keeps, from attempts in the order they were made. Ungraded
 * attempts don't count, and the earliest wins a tie. The same rule as the server's step-grade.
 */
export function keptAttempt<T extends { grade?: number | null }>(
  attempts: readonly T[],
  policy: StepGradePolicy | undefined
): T | null {
  let kept: T | null = null;
  for (const attempt of attempts) {
    if (attempt.grade == null) continue;
    if (kept === null || policy === 'LATEST' || attempt.grade > (kept.grade ?? 0)) kept = attempt;
  }
  return kept;
}
