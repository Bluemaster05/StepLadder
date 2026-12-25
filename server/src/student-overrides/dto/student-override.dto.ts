import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Max, Min } from 'class-validator';
import { IsValidIsoDate } from '../../common/validation/validationDecorators';
import {
  gradedBySummary,
  GradedByUserSummaryDto,
} from '../../submissions/dto/submission-response.dto';
import type { Assignment } from '../../assignments/entities/assignment.entity';
import type { Step } from '../../steps/entities/step.entity';
import { effectiveMaxAttempts } from '../../steps/step-completion.rule';
import type { Solution } from '../../submissions/entities/solution.entity';
import type { AssignmentDueDateOverride } from '../entities/assignment-due-date-override.entity';

export const MAX_EXTRA_ATTEMPTS = 100_000;

export class SetAttemptOverrideDto {
  @ApiProperty({
    description:
      'Extra attempts granted to this student on top of the step limit',
    example: 2,
    minimum: 1,
    maximum: MAX_EXTRA_ATTEMPTS,
  })
  @IsInt()
  @Min(1)
  @Max(MAX_EXTRA_ATTEMPTS)
  extraAttempts!: number;
}

/** Extra attempts the teacher granted one student on a limited step. */
export class AttemptOverrideDto {
  @ApiProperty({ description: 'Extra attempts added on top of the step limit' })
  extraAttempts!: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: "The step's default attempt limit",
  })
  baseMaxAttempts!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Total attempts allowed for this student (base + extra), or null if unlimited',
  })
  effectiveMaxAttempts!: number | null;

  @ApiProperty({ type: GradedByUserSummaryDto, nullable: true })
  overriddenBy!: GradedByUserSummaryDto | null;

  @ApiProperty({ type: String, nullable: true })
  overriddenAt!: string | null;
}

export class SetDueDateOverrideDto {
  @ApiProperty({
    description: 'The extended or custom due date for this student (ISO 8601)',
    example: '2026-12-31T23:59:00.000Z',
  })
  @IsValidIsoDate()
  dueDate!: string;
}

/** A per-student due date override on an assignment. */
export class DueDateOverrideDto {
  @ApiProperty({ description: 'The due date that applies to this student' })
  dueDate!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: "The assignment's class due date, or null if none is set",
  })
  originalDueDate!: string | null;

  @ApiProperty({ type: GradedByUserSummaryDto, nullable: true })
  overriddenBy!: GradedByUserSummaryDto | null;

  @ApiProperty({ type: String, nullable: true })
  overriddenAt!: string | null;
}

/** Needs extraAttemptsBy loaded on solution. */
export function attemptOverrideDto(
  step: Pick<Step, 'max_attempts'>,
  solution:
    | Pick<Solution, 'extraAttempts' | 'extraAttemptsBy' | 'extraAttemptsAt'>
    | undefined
    | null,
): AttemptOverrideDto | null {
  if (solution?.extraAttempts == null || solution.extraAttempts <= 0) {
    return null;
  }
  return {
    extraAttempts: solution.extraAttempts,
    baseMaxAttempts: step.max_attempts ?? null,
    effectiveMaxAttempts: effectiveMaxAttempts(step, solution),
    overriddenBy: solution.extraAttemptsBy
      ? gradedBySummary(solution.extraAttemptsBy)
      : null,
    overriddenAt: solution.extraAttemptsAt?.toISOString() ?? null,
  };
}

/** Needs overriddenBy loaded on override. */
export function dueDateOverrideDto(
  assignment: Pick<Assignment, 'due_date'>,
  override: AssignmentDueDateOverride | undefined | null,
): DueDateOverrideDto | null {
  if (!override) return null;
  return {
    dueDate: override.dueDate.toISOString(),
    originalDueDate: assignment.due_date?.toISOString() ?? null,
    overriddenBy: override.overriddenBy
      ? gradedBySummary(override.overriddenBy)
      : null,
    overriddenAt: override.overriddenAt.toISOString(),
  };
}
