import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  IsOptionalNotNull,
  IsValidDate,
  MaxLength,
  toStrictDate,
} from '../../common/validation/validationDecorators';
import { HTTP_METHODS } from '../../logging/dto/logs-query.dto';

export class PerformanceRangeQueryDto {
  @ApiPropertyOptional({
    description: 'Start of the range (default: 24 hours before its end)',
    type: String,
    format: 'date-time',
  })
  @Transform(toStrictDate)
  @IsValidDate()
  @IsOptionalNotNull()
  from?: Date;

  @ApiPropertyOptional({
    description: 'End of the range (default: now)',
    type: String,
    format: 'date-time',
  })
  @Transform(toStrictDate)
  @IsValidDate()
  @IsOptionalNotNull()
  to?: Date;
}

export class RequestPerformanceQueryDto extends PerformanceRangeQueryDto {
  @ApiPropertyOptional({ description: 'Only this method', example: 'GET' })
  @IsIn(HTTP_METHODS)
  @IsOptional()
  method?: string;

  @ApiPropertyOptional({
    description: 'Only this route, exactly',
    example: '/api/submissions/:id',
  })
  @IsString()
  @MaxLength(300)
  @IsOptional()
  route?: string;
}

// Wider than the platform's own slow limit: this is for the unusually quick and slow ones
export const MIN_ENDPOINT_LIMIT_MS = 1;
export const MAX_ENDPOINT_LIMIT_MS = 600_000;

const LimitProperty = (description: string) =>
  ApiProperty({
    type: Number,
    nullable: true,
    minimum: MIN_ENDPOINT_LIMIT_MS,
    maximum: MAX_ENDPOINT_LIMIT_MS,
    description,
  });

const isSet = (_: object, value: unknown) => value !== null;

export class EndpointLimitsDto {
  @LimitProperty(
    "Requests at least this long (ms) count as slow and are recorded; null uses the platform's limit",
  )
  @ValidateIf(isSet)
  @IsInt()
  @Min(MIN_ENDPOINT_LIMIT_MS)
  @Max(MAX_ENDPOINT_LIMIT_MS)
  slowRequestMs!: number | null;

  @LimitProperty(
    'Requests at least this long (ms) are flagged as well as recorded; null turns flagging off',
  )
  @ValidateIf(isSet)
  @IsInt()
  @Min(MIN_ENDPOINT_LIMIT_MS)
  @Max(MAX_ENDPOINT_LIMIT_MS)
  flagOverMs!: number | null;
}

export class UpdateEndpointLimitsDto extends EndpointLimitsDto {
  @ApiProperty({ example: 'GET' })
  @IsIn(HTTP_METHODS)
  method!: string;

  @ApiProperty({ example: '/api/submissions/:id' })
  @IsString()
  @MaxLength(300)
  route!: string;
}

const Measure = (description: string) =>
  ApiProperty({ type: Number, nullable: true, description });

export class LatencyDto {
  @ApiProperty({ description: 'Requests measured' })
  count!: number;

  @Measure('Half of requests were at least this fast (ms)')
  p50Ms!: number | null;

  @Measure('95% of requests were at least this fast (ms)')
  p95Ms!: number | null;

  @Measure('99% of requests were at least this fast (ms)')
  p99Ms!: number | null;

  @Measure('The slowest request (ms)')
  maxMs!: number | null;

  @ApiProperty({
    description:
      "Requests that reached their endpoint's slow limit, as it is now",
  })
  slowCount!: number;

  @ApiProperty({
    description:
      "Requests that reached their endpoint's flag limit, as it was when they ran",
  })
  flaggedCount!: number;

  @ApiProperty({ description: 'Requests that failed with a 5xx' })
  errorCount!: number;

  @Measure('Average time (ms)')
  avgMs!: number | null;

  @Measure('Average time spent waiting on the database (ms)')
  avgDbMs!: number | null;

  @Measure('Average database queries per request')
  avgQueries!: number | null;
}

export class LatencyBucketDto extends LatencyDto {
  @ApiProperty({ type: String, format: 'date-time' })
  at!: Date;
}

export class RequestPerformanceDto {
  @ApiProperty({ type: LatencyDto })
  summary!: LatencyDto;

  @ApiProperty({ description: 'Seconds each bucket covers' })
  bucketSeconds!: number;

  @ApiProperty({ type: [LatencyBucketDto] })
  buckets!: LatencyBucketDto[];

  @ApiProperty({
    description:
      "The platform's slow limit (ms), for endpoints without their own",
  })
  slowRequestMs!: number;

  @ApiProperty({
    type: EndpointLimitsDto,
    nullable: true,
    description: "The endpoint's own limits; null unless one was asked for",
  })
  limits!: EndpointLimitsDto | null;
}

export class EndpointPerformanceDto extends LatencyDto {
  @ApiProperty({ example: 'GET' })
  method!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Null for requests no route matched',
    example: '/api/submissions/:id',
  })
  route!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The controller that handles it; null when the API has no such route (any more)',
    example: 'Submissions',
  })
  controller!: string | null;

  @ApiProperty({ type: EndpointLimitsDto })
  limits!: EndpointLimitsDto;

  @ApiProperty({ description: 'Time spent on this endpoint in total (ms)' })
  totalMs!: number;
}

export class ServerBucketDto {
  @ApiProperty({ type: String, format: 'date-time' })
  at!: Date;

  @Measure('CPU use of the whole machine: the average (%)')
  cpuPercent!: number | null;

  @Measure('Memory use of the whole machine: the highest (%)')
  memoryPercent!: number | null;

  @Measure('p99 event loop delay: the highest (ms)')
  eventLoopDelayMs!: number | null;

  @Measure('Round trip of a trivial query: the highest (ms)')
  dbPingMs!: number | null;

  @Measure('Grading runs under way: the most at once')
  gradingRunning!: number | null;

  @Measure('Grading runs waiting: the most at once')
  gradingQueued!: number | null;
}

export class ServerPerformanceDto {
  @ApiProperty({
    description:
      'Whether Redis answers right now. Grading, playground runs and email need it',
  })
  redisReachable!: boolean;

  @ApiProperty({ description: 'Seconds each bucket covers' })
  bucketSeconds!: number;

  @ApiProperty({ type: [ServerBucketDto] })
  buckets!: ServerBucketDto[];
}
