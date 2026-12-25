import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** Whether a student's latest attempt on a step has a grade. */
export enum GraderQueueStateEnum {
  NEEDS_GRADING = 'needs-grading',
  GRADED = 'graded',
}

export enum GraderQueueSortEnum {
  /** Newest submission first */
  RECENT = 'recent',
  /** By course and assignment, newest submission first in each */
  ASSIGNMENT = 'assignment',
  /** By course, assignment and step, then student name */
  STEP = 'step',
}

/** Where submissions come from. Without any of these: every course that isn't archived. */
export class GraderQueueScopeQueryDto {
  @ApiPropertyOptional({ description: 'Only this course', example: 1 })
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  @IsOptional()
  courseId?: number;

  @ApiPropertyOptional({ description: 'Only this assignment', example: 1 })
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  @IsOptional()
  assignmentId?: number;
}

export class GraderQueueQueryDto extends GraderQueueScopeQueryDto {
  @ApiPropertyOptional({ description: 'Only this step', example: 2 })
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  @IsOptional()
  stepId?: number;

  @ApiPropertyOptional({
    enum: GraderQueueStateEnum,
    enumName: 'GraderQueueStateEnum',
    description: 'Default needs-grading',
  })
  @IsEnum(GraderQueueStateEnum)
  @IsOptional()
  state?: GraderQueueStateEnum;

  @ApiPropertyOptional({
    enum: GraderQueueSortEnum,
    enumName: 'GraderQueueSortEnum',
    description: 'Default recent',
  })
  @IsEnum(GraderQueueSortEnum)
  @IsOptional()
  sort?: GraderQueueSortEnum;

  @ApiPropertyOptional({
    description: 'Only students whose email or name contains this text',
  })
  @IsString()
  @MaxLength(100)
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({
    description:
      'nextCursor from the previous page. Only good for the sort it came from.',
  })
  @IsString()
  @MaxLength(1000)
  @IsOptional()
  cursor?: string;

  @ApiPropertyOptional({ description: 'Page size (1-100, default 50)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  limit?: number;

  @ApiPropertyOptional({
    description:
      'Also return the first row opened, as from GET /grader-queue/:solutionId, for a page that opens it right away',
    type: Boolean,
  })
  @Transform(({ value }: { value: unknown }) =>
    value === undefined ? undefined : value === true || value === 'true',
  )
  @IsBoolean()
  @IsOptional()
  openFirst?: boolean;
}
