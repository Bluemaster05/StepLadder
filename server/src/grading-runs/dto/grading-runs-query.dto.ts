import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { GradingStatusEnum } from '../../submissions/enums/gradingStatus.enum';
import { GradingRunTriggerEnum } from '../enums/gradingRunTrigger.enum';
import { IsStorableDate, MaxLength } from '../../common/validation/decorators';

/** Where runs come from. Shared by the list, summary and health endpoints. */
export class GradingRunsScopeQueryDto {
  @ApiPropertyOptional({ description: 'Only runs in this course', example: 1 })
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  @IsOptional()
  courseId?: number;

  @ApiPropertyOptional({
    description: 'Only runs in this assignment',
    example: 1,
  })
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  @IsOptional()
  assignmentId?: number;

  @ApiPropertyOptional({ description: 'Only runs for this step', example: 2 })
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  @IsOptional()
  stepId?: number;

  @ApiPropertyOptional({
    description:
      "Include runs of submissions made by the course's teacher or TAs (e.g. trying out a grader). Defaults to true.",
    example: true,
    type: Boolean,
  })
  @Transform(({ value }: { value: unknown }) =>
    value === undefined ? undefined : value === true || value === 'true',
  )
  @IsBoolean()
  @IsOptional()
  includeStaff?: boolean;

  @ApiPropertyOptional({
    description:
      'Only runs in courses you teach. Platform admins otherwise get every course.',
    example: true,
    type: Boolean,
  })
  @Transform(({ value }: { value: unknown }) =>
    value === undefined ? undefined : value === true || value === 'true',
  )
  @IsBoolean()
  @IsOptional()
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
  @Type(() => Date)
  @IsStorableDate()
  @IsOptional()
  from?: Date;

  @ApiPropertyOptional({
    description: 'Only runs queued before this time',
    type: String,
    format: 'date-time',
  })
  @Type(() => Date)
  @IsStorableDate()
  @IsOptional()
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
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  limit?: number;
}

export class GradingRunsListQueryDto extends GradingRunsFilterQueryDto {
  @ApiPropertyOptional({
    description: 'nextCursor from the previous page',
    example: 120,
  })
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  @IsOptional()
  cursor?: number;

  @ApiPropertyOptional({
    description: 'Page size (1-100, default 50)',
    example: 50,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  limit?: number;
}
