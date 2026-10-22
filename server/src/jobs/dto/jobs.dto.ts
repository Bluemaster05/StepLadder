import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';
import { JobRunStatusEnum } from '../enums/jobRunStatus.enum';
import { JobRunTriggerEnum } from '../enums/jobRunTrigger.enum';

export const MIN_EVERY_MINUTES = 15;
export const MAX_EVERY_MINUTES = 30 * 24 * 60;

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

  @ApiProperty() everyMinutes!: number;

  @ApiProperty() defaultEveryMinutes!: number;

  @ApiProperty({ type: String, format: 'date-time' })
  nextRunAt!: Date;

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
  @IsOptional()
  enabled?: boolean;

  @ApiPropertyOptional({
    description: `How often it runs, in minutes (${MIN_EVERY_MINUTES}-${MAX_EVERY_MINUTES})`,
    minimum: MIN_EVERY_MINUTES,
    maximum: MAX_EVERY_MINUTES,
  })
  @IsInt()
  @Min(MIN_EVERY_MINUTES)
  @Max(MAX_EVERY_MINUTES)
  @IsOptional()
  everyMinutes?: number;
}

export class JobRunsQueryDto {
  @ApiPropertyOptional({ description: 'Page number, from 1 (default 1)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  page?: number;

  @ApiPropertyOptional({ description: 'Runs per page (1-100, default 20)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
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
