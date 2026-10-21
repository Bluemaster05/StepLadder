import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import { RequestLogModeEnum } from '../enums/requestLogMode.enum';

export const MIN_LOG_RETENTION_DAYS = 1;
export const MAX_LOG_RETENTION_DAYS = 365;

export class LoggingSettingsDto {
  @ApiProperty({
    enum: RequestLogModeEnum,
    enumName: 'RequestLogModeEnum',
    description:
      'ERRORS keeps requests that failed with a 5xx, logged an error, or that the client gave up on after 10 seconds or more (stored as 499); ALL keeps every request',
  })
  requestLogMode!: RequestLogModeEnum;

  @ApiProperty({
    description: 'Logs and request log rows older than this are deleted',
    example: 30,
  })
  logRetentionDays!: number;
}

export class UpdateLoggingSettingsDto {
  @ApiPropertyOptional({
    enum: RequestLogModeEnum,
    enumName: 'RequestLogModeEnum',
  })
  @IsEnum(RequestLogModeEnum)
  @IsOptional()
  requestLogMode?: RequestLogModeEnum;

  @ApiPropertyOptional({
    minimum: MIN_LOG_RETENTION_DAYS,
    maximum: MAX_LOG_RETENTION_DAYS,
    example: 30,
  })
  @IsInt()
  @Min(MIN_LOG_RETENTION_DAYS)
  @Max(MAX_LOG_RETENTION_DAYS)
  @IsOptional()
  logRetentionDays?: number;
}
