import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDate,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { LogLevelEnum } from '../enums/logLevel.enum';
import { LogSourceEnum } from '../enums/logSource.enum';

export const STATUS_CLASSES = ['2xx', '3xx', '4xx', '5xx'] as const;
export type StatusClass = (typeof STATUS_CLASSES)[number];

const toBoolean = ({ value }: { value: unknown }) =>
  value === undefined ? undefined : value === true || value === 'true';

/** Paging and time range, shared by both logs. */
class LogsPageQueryDto {
  @ApiPropertyOptional({
    description: 'Only entries at or after this time',
    type: String,
    format: 'date-time',
  })
  @Type(() => Date)
  @IsDate()
  @IsOptional()
  from?: Date;

  @ApiPropertyOptional({
    description: 'Only entries before this time',
    type: String,
    format: 'date-time',
  })
  @Type(() => Date)
  @IsDate()
  @IsOptional()
  to?: Date;

  @ApiPropertyOptional({ description: 'nextCursor from the previous page' })
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  @IsOptional()
  cursor?: number;

  @ApiPropertyOptional({ description: 'Page size (1-100, default 50)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  limit?: number;
}

export class RequestLogsQueryDto extends LogsPageQueryDto {
  @ApiPropertyOptional({ enum: STATUS_CLASSES })
  @IsIn(STATUS_CLASSES)
  @IsOptional()
  status?: StatusClass;

  @ApiPropertyOptional({ example: 'POST' })
  @IsIn(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'])
  @IsOptional()
  method?: string;

  @ApiPropertyOptional({
    description: 'Only requests whose path contains this text',
    example: '/api/submissions',
  })
  @IsString()
  @MaxLength(200)
  @IsOptional()
  path?: string;

  @ApiPropertyOptional({
    description: "Only requests whose user's email contains this text",
  })
  @IsString()
  @MaxLength(100)
  @IsOptional()
  user?: string;

  @ApiPropertyOptional({
    description: 'Only requests that logged an error or warning',
    type: Boolean,
  })
  @Transform(toBoolean)
  @IsBoolean()
  @IsOptional()
  hasLogs?: boolean;

  @ApiPropertyOptional({ description: 'The X-Request-Id of one request' })
  @IsUUID()
  @IsOptional()
  requestId?: string;
}

export class AppLogsQueryDto extends LogsPageQueryDto {
  @ApiPropertyOptional({ enum: LogLevelEnum, enumName: 'LogLevelEnum' })
  @IsEnum(LogLevelEnum)
  @IsOptional()
  level?: LogLevelEnum;

  @ApiPropertyOptional({ enum: LogSourceEnum, enumName: 'LogSourceEnum' })
  @IsEnum(LogSourceEnum)
  @IsOptional()
  source?: LogSourceEnum;

  @ApiPropertyOptional({
    description: 'Only logs whose message or context contains this text',
  })
  @IsString()
  @MaxLength(200)
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({ description: 'Only logs from this request' })
  @IsUUID()
  @IsOptional()
  requestId?: string;

  @ApiPropertyOptional({ description: 'Only logs from this grading run' })
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  @IsOptional()
  gradingRunId?: number;
}
