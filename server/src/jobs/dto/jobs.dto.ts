import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  IsOptionalNotNull,
  MAX_PAGE,
  toStrictNumber,
} from '../../common/validation/validationDecorators';
import { JobRunStatusEnum } from '../enums/jobRunStatus.enum';
import { JobRunTriggerEnum } from '../enums/jobRunTrigger.enum';

import { MAX_EVERY_MINUTES, MIN_EVERY_MINUTES } from '../schedule';

export class JobRunDto {
  @ApiProperty() id!: number;

  @ApiProperty() jobKey!: string;

  @ApiProperty({ enum: JobRunTriggerEnum, enumName: 'JobRunTriggerEnum' })
  trigger!: JobRunTriggerEnum;

  @ApiProperty({ enum: JobRunStatusEnum, enumName: 'JobRunStatusEnum' })
  status!: JobRunStatusEnum;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The admin who pressed Run now',
  })
  triggeredByEmail!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  startedAt!: Date;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  finishedAt!: Date | null;

  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'number' },
    nullable: true,
    description: 'What the job did, e.g. { "appLogs": 12 }',
  })
  result!: Record<string, number> | null;

  @ApiProperty({ type: String, nullable: true })
  error!: string | null;

  @ApiProperty({ description: 'hostname:pid of the API process that ran it' })
  processId!: string;
}

export class PlatformJobDto {
  @ApiProperty({ example: 'prune-old-logs' })
  key!: string;

  @ApiProperty() name!: string;

  @ApiProperty() description!: string;

  @ApiProperty({ description: 'Whether it runs on its schedule' })
  enabled!: boolean;

  @ApiProperty({
    description: 'How often it runs, in minutes, when it has no cron schedule',
  })
  everyMinutes!: number;

  @ApiProperty() defaultEveryMinutes!: number;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'When set, it runs at these times instead of every everyMinutes',
    example: '0 15 * * *',
  })
  cron!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The timezone the cron times are in',
    example: 'America/Chicago',
  })
  timezone!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  nextRunAt!: Date;

  @ApiProperty({
    type: String,
    format: 'date-time',
    isArray: true,
    description:
      'The next few times it runs on its schedule; empty when the schedule is off',
  })
  upcomingRuns!: Date[];

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'When the run in progress started; null when not running',
  })
  runningSince!: Date | null;

  @ApiProperty({ type: JobRunDto, nullable: true })
  lastRun!: JobRunDto | null;
}

export class UpdatePlatformJobDto {
  @ApiPropertyOptional({ description: 'Whether it runs on its schedule' })
  @IsBoolean()
  @IsOptionalNotNull()
  enabled?: boolean;

  @ApiPropertyOptional({
    description: `How often it runs, in minutes (${MIN_EVERY_MINUTES}-${MAX_EVERY_MINUTES})`,
    minimum: MIN_EVERY_MINUTES,
    maximum: MAX_EVERY_MINUTES,
  })
  @IsInt()
  @Min(MIN_EVERY_MINUTES)
  @Max(MAX_EVERY_MINUTES)
  @IsOptionalNotNull()
  everyMinutes?: number;

  @ApiPropertyOptional({
    description:
      'Run at the times this 5-field cron expression names instead of every everyMinutes. Send everyMinutes to go back to a plain interval',
    example: '0 15 * * *',
  })
  @IsString()
  @MaxLength(100)
  @IsOptionalNotNull()
  cron?: string;

  @ApiPropertyOptional({
    description: 'IANA timezone for the cron times (default UTC)',
    example: 'America/Chicago',
  })
  @IsString()
  @MaxLength(64)
  @IsOptionalNotNull()
  timezone?: string;
}

export class JobRunsQueryDto {
  @ApiPropertyOptional({ description: 'Page number, from 1 (default 1)' })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE)
  @IsOptionalNotNull()
  page?: number;

  @ApiPropertyOptional({ description: 'Runs per page (1-100, default 20)' })
  @Transform(toStrictNumber)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptionalNotNull()
  pageSize?: number;
}

export class JobRunListResponseDto {
  @ApiProperty({ type: [JobRunDto] })
  items!: JobRunDto[];

  @ApiProperty({ description: 'The page returned, from 1' })
  page!: number;

  @ApiProperty() pageSize!: number;

  @ApiProperty({ description: 'At least 1, even with no runs' })
  totalPages!: number;
}
