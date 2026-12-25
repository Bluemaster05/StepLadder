import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Max, Min } from 'class-validator';
import { MAX_PG_INT } from '../../common/validation/validationDecorators';
import {
  gradedBySummary,
  GradedByUserSummaryDto,
} from '../../submissions/dto/submission-response.dto';
import type { Solution } from '../../submissions/entities/solution.entity';
import type { AssignmentGradeOverride } from '../entities/assignment-grade-override.entity';

export class SetGradeOverrideDto {
  @ApiProperty({
    description:
      'The grade that counts, at most the points the step or assignment is worth',
    example: 8,
  })
  @IsInt()
  @Min(0)
  @Max(MAX_PG_INT)
  grade!: number;
}

/** A grade the teacher set in place of the one the student's work earned. */
export class GradeOverrideDto {
  @ApiProperty({ description: 'The grade that counts' })
  grade!: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'The grade without the override; null when nothing is graded',
  })
  originalGrade!: number | null;

  @ApiProperty({ type: GradedByUserSummaryDto, nullable: true })
  overriddenBy!: GradedByUserSummaryDto | null;

  @ApiProperty({ type: String, nullable: true })
  overriddenAt!: string | null;
}

/** Needs gradeOverriddenBy loaded. */
export function stepOverrideDto(
  solution:
    | Pick<
        Solution,
        'gradeOverride' | 'gradeOverriddenBy' | 'gradeOverriddenAt'
      >
    | undefined
    | null,
  originalGrade: number | null,
): GradeOverrideDto | null {
  if (solution?.gradeOverride == null) return null;
  return {
    grade: solution.gradeOverride,
    originalGrade,
    overriddenBy: solution.gradeOverriddenBy
      ? gradedBySummary(solution.gradeOverriddenBy)
      : null,
    overriddenAt: solution.gradeOverriddenAt?.toISOString() ?? null,
  };
}

/** Needs overriddenBy loaded. */
export function assignmentOverrideDto(
  override: AssignmentGradeOverride | undefined | null,
  originalGrade: number,
): GradeOverrideDto | null {
  if (!override) return null;
  return {
    grade: override.grade,
    originalGrade,
    overriddenBy: override.overriddenBy
      ? gradedBySummary(override.overriddenBy)
      : null,
    overriddenAt: override.overriddenAt.toISOString(),
  };
}
