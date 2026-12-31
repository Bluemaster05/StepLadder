import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { PageQueryDto } from '../../common/dto/page.dto';
import {
  IsOptionalNotNull,
  IsPositiveId,
  MaxLength,
  toStrictBoolean,
  toStrictNumber,
} from '../../common/validation/validationDecorators';

/** Whether a student's latest attempt on a step has a grade. */
export enum GraderQueueStateEnum {
  NEEDS_GRADING = 'needs-grading',
  GRADED = 'graded',
}

export enum GraderQueueSortEnum {
  /** Newest submission first */
  RECENT = 'recent',
  /** Oldest submission first */
  WAITING = 'waiting',
  /** By course and assignment, newest submission first in each */
  ASSIGNMENT = 'assignment',
  /** By course, assignment and step, then student name */
  STEP = 'step',
}

/** Where submissions come from. Without any of these: every course that isn't archived. */
export class GraderQueueScopeQueryDto {
  @ApiPropertyOptional({ description: 'Only this course', example: 1 })
  @Transform(toStrictNumber)
  @IsPositiveId()
  @IsOptionalNotNull()
  courseId?: number;

  @ApiPropertyOptional({ description: 'Only this assignment', example: 1 })
  @Transform(toStrictNumber)
  @IsPositiveId()
  @IsOptionalNotNull()
  assignmentId?: number;
}

export class GraderQueueQueryDto extends GraderQueueScopeQueryDto {
  @ApiPropertyOptional({ description: 'Only this step', example: 2 })
  @Transform(toStrictNumber)
  @IsPositiveId()
  @IsOptionalNotNull()
  stepId?: number;

  @ApiPropertyOptional({
    description: 'Only steps a teacher or TA grades by hand',
    type: Boolean,
  })
  @Transform(toStrictBoolean)
  @IsBoolean()
  @IsOptionalNotNull()
  manualOnly?: boolean;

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
  @Transform(toStrictNumber)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptionalNotNull()
  limit?: number;
}

export class GraderQueueStudentsQueryDto extends IntersectionType(
  GraderQueueScopeQueryDto,
  PageQueryDto,
) {
  @ApiPropertyOptional({ description: 'Only this step', example: 2 })
  @Transform(toStrictNumber)
  @IsPositiveId()
  @IsOptionalNotNull()
  stepId?: number;

  @ApiPropertyOptional({
    description: 'Only students whose email or name contains this text',
  })
  @IsString()
  @MaxLength(100)
  @IsOptional()
  search?: string;
}

export class GraderQueueStudentWorkQueryDto {
  @ApiProperty({ description: 'The course the work is from', example: 1 })
  @Transform(toStrictNumber)
  @IsPositiveId()
  courseId!: number;

  @ApiPropertyOptional({ description: 'Only this assignment', example: 1 })
  @Transform(toStrictNumber)
  @IsPositiveId()
  @IsOptionalNotNull()
  assignmentId?: number;
}
