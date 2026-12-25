import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsInt, Max, Min } from 'class-validator';
import { IsOptionalNotNull } from '../../common/validation/validationDecorators';
import { RequestLogModeEnum } from '../enums/requestLogMode.enum';

export const MIN_LOG_RETENTION_DAYS = 1;
export const MAX_LOG_RETENTION_DAYS = 365;
export const MIN_SLOW_REQUEST_MS = 50;
export const MAX_SLOW_REQUEST_MS = 60_000;

export class LoggingSettingsDto {
  @ApiProperty({
    enum: RequestLogModeEnum,
    enumName: 'RequestLogModeEnum',
    description:
      'ERRORS keeps requests that failed with a 5xx, logged an error, or were slow or flagged (stored as 499 when the client gave up first); ALL keeps every request',
  })
  requestLogMode!: RequestLogModeEnum;

  @ApiProperty({
    description: 'Logs and request log rows older than this are deleted',
    example: 30,
  })
  logRetentionDays!: number;

  @ApiProperty({
    description:
      'Requests that take at least this many milliseconds count as slow and are always recorded. Endpoints can have their own limit (/api/admin/performance/limits)',
    example: 1000,
  })
  slowRequestMs!: number;
}

export class UpdateLoggingSettingsDto {
  @ApiPropertyOptional({
    enum: RequestLogModeEnum,
    enumName: 'RequestLogModeEnum',
  })
  @IsEnum(RequestLogModeEnum)
  @IsOptionalNotNull()
  requestLogMode?: RequestLogModeEnum;

  @ApiPropertyOptional({
    minimum: MIN_LOG_RETENTION_DAYS,
    maximum: MAX_LOG_RETENTION_DAYS,
    example: 30,
  })
  @IsInt()
  @Min(MIN_LOG_RETENTION_DAYS)
  @Max(MAX_LOG_RETENTION_DAYS)
  @IsOptionalNotNull()
  logRetentionDays?: number;

  @ApiPropertyOptional({
    minimum: MIN_SLOW_REQUEST_MS,
    maximum: MAX_SLOW_REQUEST_MS,
    example: 1000,
  })
  @IsInt()
  @Min(MIN_SLOW_REQUEST_MS)
  @Max(MAX_SLOW_REQUEST_MS)
  @IsOptionalNotNull()
  slowRequestMs?: number;
}
