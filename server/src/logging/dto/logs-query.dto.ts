import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { LogLevelEnum } from '../enums/logLevel.enum';
import { LogSourceEnum } from '../enums/logSource.enum';
import { IsStorableDate, MaxLength } from '../../common/validation/decorators';

export const STATUS_CLASSES = ['2xx', '3xx', '4xx', '5xx'] as const;
export type StatusClass = (typeof STATUS_CLASSES)[number];

export const HTTP_METHODS = [
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'OPTIONS',
  'HEAD',
] as const;

export const REQUEST_LOG_SORTS = ['newest', 'slowest'] as const;
export type RequestLogSort = (typeof REQUEST_LOG_SORTS)[number];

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
  @IsStorableDate()
  @IsOptional()
  from?: Date;

  @ApiPropertyOptional({
    description: 'Only entries before this time',
    type: String,
    format: 'date-time',
  })
  @Type(() => Date)
  @IsStorableDate()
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
  @IsIn(HTTP_METHODS)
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
    description: 'Only requests to this route, exactly',
    example: '/api/submissions/:id',
  })
  @IsString()
  @MaxLength(300)
  @IsOptional()
  route?: string;

  @ApiPropertyOptional({
    description: 'Only requests that took at least this many milliseconds',
  })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @IsOptional()
  minDurationMs?: number;

  @ApiPropertyOptional({
    enum: REQUEST_LOG_SORTS,
    description:
      'newest (the default), or slowest, which returns one page: nextCursor is always null and cursor is ignored',
  })
  @IsIn(REQUEST_LOG_SORTS)
  @IsOptional()
  sort?: RequestLogSort;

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

  @ApiPropertyOptional({
    description: "Only requests that reached their endpoint's flag limit",
    type: Boolean,
  })
  @Transform(toBoolean)
  @IsBoolean()
  @IsOptional()
  flagged?: boolean;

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
