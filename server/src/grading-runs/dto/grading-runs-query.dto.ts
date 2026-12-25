import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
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
import {
  IsOptionalNotNull,
  IsPositiveId,
  IsValidDate,
  MaxLength,
  toStrictBoolean,
  toStrictDate,
  toStrictNumber,
} from '../../common/validation/validationDecorators';
import { GradingStatusEnum } from '../../submissions/enums/gradingStatus.enum';
import { GradingRunTriggerEnum } from '../enums/gradingRunTrigger.enum';

/** Where runs come from. Shared by the list, summary and health endpoints. */
export class GradingRunsScopeQueryDto {
  @ApiPropertyOptional({ description: 'Only runs in this course', example: 1 })
  @Transform(toStrictNumber)
  @IsPositiveId()
  @IsOptionalNotNull()
  courseId?: number;

  @ApiPropertyOptional({
    description: 'Only runs in this assignment',
    example: 1,
  })
  @Transform(toStrictNumber)
  @IsPositiveId()
  @IsOptionalNotNull()
  assignmentId?: number;

  @ApiPropertyOptional({ description: 'Only runs for this step', example: 2 })
  @Transform(toStrictNumber)
  @IsPositiveId()
  @IsOptionalNotNull()
  stepId?: number;

  @ApiPropertyOptional({
    description:
      "Include runs of submissions made by the course's teacher or TAs (e.g. trying out a grader). Defaults to true.",
    example: true,
    type: Boolean,
  })
  @Transform(toStrictBoolean)
  @IsBoolean()
  @IsOptionalNotNull()
  includeStaff?: boolean;

  @ApiPropertyOptional({
    description:
      'Only runs in courses you teach. Platform admins otherwise get every course.',
    example: true,
    type: Boolean,
  })
  @Transform(toStrictBoolean)
  @IsBoolean()
  @IsOptionalNotNull()
  mine?: boolean;
}

/** Filters for the runs table and summary. */
export class GradingRunsFilterQueryDto extends GradingRunsScopeQueryDto {
  @ApiPropertyOptional({
    enum: GradingStatusEnum,
    enumName: 'GradingStatusEnum',
  })
  @IsEnum(GradingStatusEnum)
  @IsOptional()
  status?: GradingStatusEnum;

  @ApiPropertyOptional({
    enum: GradingRunTriggerEnum,
    enumName: 'GradingRunTriggerEnum',
  })
  @IsEnum(GradingRunTriggerEnum)
  @IsOptional()
  trigger?: GradingRunTriggerEnum;

  @ApiPropertyOptional({
    description: 'Only runs queued at or after this time',
    example: '2026-09-29T00:00:00.000Z',
    type: String,
    format: 'date-time',
  })
  @Transform(toStrictDate)
  @IsValidDate()
  @IsOptionalNotNull()
  from?: Date;

  @ApiPropertyOptional({
    description: 'Only runs queued before this time',
    type: String,
    format: 'date-time',
  })
  @Transform(toStrictDate)
  @IsValidDate()
  @IsOptionalNotNull()
  to?: Date;

  @ApiPropertyOptional({
    description: 'Only runs whose student email or name contains this text',
    example: 'student',
  })
  @IsString()
  @MaxLength(100)
  @IsOptional()
  student?: string;
}

export enum GradingRunGroupByEnum {
  ASSIGNMENT = 'assignment',
  STEP = 'step',
}

export class GradingRunGroupsQueryDto extends GradingRunsScopeQueryDto {
  @ApiProperty({
    enum: GradingRunGroupByEnum,
    enumName: 'GradingRunGroupByEnum',
  })
  @IsEnum(GradingRunGroupByEnum)
  by!: GradingRunGroupByEnum;

  @ApiPropertyOptional({ description: 'Groups returned (1-100, default 20)' })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptionalNotNull()
  limit?: number;
}

export class GradingRunsListQueryDto extends GradingRunsFilterQueryDto {
  @ApiPropertyOptional({
    description: 'nextCursor from the previous page',
    example: 120,
  })
  @Transform(toStrictNumber)
  @IsPositiveId()
  @IsOptionalNotNull()
  cursor?: number;

  @ApiPropertyOptional({
    description: 'Page size (1-100, default 50)',
    example: 50,
  })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptionalNotNull()
  limit?: number;
}
