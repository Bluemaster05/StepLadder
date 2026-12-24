import { ApiProperty } from '@nestjs/swagger';
import { LogLevelEnum } from '../enums/logLevel.enum';
import { LogSourceEnum } from '../enums/logSource.enum';
import { Role } from '../../users/enums/role.enum';

export class AppLogListItemDto {
  @ApiProperty() id!: number;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ enum: LogLevelEnum, enumName: 'LogLevelEnum' })
  level!: LogLevelEnum;

  @ApiProperty({ enum: LogSourceEnum, enumName: 'LogSourceEnum' })
  source!: LogSourceEnum;

  @ApiProperty({ type: String, nullable: true, example: 'GradingWorker' })
  context!: string | null;

  @ApiProperty()
  message!: string;

  @ApiProperty({ description: 'Whether the log has a stack trace' })
  hasStack!: boolean;

  @ApiProperty({ type: String, nullable: true })
  requestId!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The request line, e.g. "POST /api/submissions"',
  })
  request!: string | null;

  @ApiProperty({ type: Number, nullable: true })
  gradingRunId!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  submissionId!: number | null;

  @ApiProperty({ description: 'hostname:pid of the process that logged it' })
  processId!: string;
}

export class AppLogDetailDto extends AppLogListItemDto {
  @ApiProperty({ type: String, nullable: true })
  stack!: string | null;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    nullable: true,
    description: 'Anything else passed to the logger',
  })
  meta!: Record<string, unknown> | null;

  @ApiProperty({
    description: 'Whether the request this log came from is in the request log',
  })
  requestRecorded!: boolean;
}

export class AppLogListResponseDto {
  @ApiProperty({ type: [AppLogListItemDto] })
  items!: AppLogListItemDto[];

  @ApiProperty({
    description: 'Pass as cursor to get the next page; null on the last page',
    type: Number,
    nullable: true,
  })
  nextCursor!: number | null;
}

export class RequestLogListItemDto {
  @ApiProperty() id!: number;

  @ApiProperty() requestId!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ example: 'POST' })
  method!: string;

  @ApiProperty({ example: '/api/submissions' })
  path!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '/api/submissions/:id',
  })
  route!: string | null;

  @ApiProperty() statusCode!: number;

  @ApiProperty() durationMs!: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      "The endpoint's flag limit this request reached (ms), as it was then; null if it isn't flagged",
  })
  flaggedOverMs!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Time spent waiting on the database (ms); null if it was not measured',
  })
  dbMs!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Database queries run',
  })
  queryCount!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  userId!: number | null;

  @ApiProperty({ type: String, nullable: true })
  userEmail!: string | null;

  @ApiProperty({ enum: Role, enumName: 'Role', isArray: true, nullable: true })
  userRoles!: Role[] | null;

  @ApiProperty({ type: String, nullable: true })
  errorName!: string | null;

  @ApiProperty({ type: String, nullable: true })
  errorMessage!: string | null;

  @ApiProperty({ description: 'Errors logged while the request ran' })
  errorCount!: number;

  @ApiProperty({ description: 'Warnings logged while the request ran' })
  warnCount!: number;
}

export class QueryGroupDto {
  @ApiProperty({ description: 'The SQL, without its values' })
  sql!: string;

  @ApiProperty({ description: 'Times the request ran it' })
  count!: number;

  @ApiProperty({ description: 'Time all of them took (ms)' })
  totalMs!: number;

  @ApiProperty({ description: 'Time the slowest one took (ms)' })
  maxMs!: number;
}

export class RequestLogDetailDto extends RequestLogListItemDto {
  @ApiProperty({
    type: [QueryGroupDto],
    nullable: true,
    description: 'The SQL that took the most time, slowest first (at most 10)',
  })
  slowestQueries!: QueryGroupDto[] | null;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    nullable: true,
  })
  query!: Record<string, unknown> | null;

  @ApiProperty({ type: String, nullable: true })
  ip!: string | null;

  @ApiProperty({ type: String, nullable: true })
  userAgent!: string | null;

  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string' },
    nullable: true,
    description: 'Secret headers and cookies are redacted',
  })
  requestHeaders!: Record<string, string> | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Redacted and capped. Uploads show only the file name and size',
  })
  requestBody!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Redacted and capped',
  })
  responseBody!: string | null;

  @ApiProperty({
    type: [AppLogDetailDto],
    description:
      'The first 200 logs from this request, oldest first, including logs from grading jobs it queued',
  })
  logs!: AppLogDetailDto[];

  @ApiProperty({ description: 'How many logs the request has in all' })
  totalLogs!: number;
}

export class RequestLogListResponseDto {
  @ApiProperty({ type: [RequestLogListItemDto] })
  items!: RequestLogListItemDto[];

  @ApiProperty({
    description: 'Pass as cursor to get the next page; null on the last page',
    type: Number,
    nullable: true,
  })
  nextCursor!: number | null;
}
