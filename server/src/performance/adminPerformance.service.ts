import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { LoggingSettingsService } from '../logging/loggingSettings.service';
import { EndpointLimit } from './entities/endpoint-limit.entity';
import {
  EndpointLimitsDto,
  EndpointPerformanceDto,
  LatencyDto,
  PerformanceRangeQueryDto,
  RequestPerformanceDto,
  RequestPerformanceQueryDto,
  ServerBucketDto,
  ServerPerformanceDto,
  UpdateEndpointLimitsDto,
} from './dto/performance.dto';
import { GradingQueueService } from '../submissions/grading-queue.service';
import { RouteControllers } from './routeControllers.service';
import { bucketSecondsFor, bucketStarts, MAX_RANGE_DAYS } from './timeBuckets';

// Redis usually answers in a millisecond, and the page waits for this
const REDIS_CHECK_MS = 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

type ServerMeasures = Omit<ServerBucketDto, 'at'>;
interface BucketRow {
  // Seconds since 1970
  bucket: number;
}

// Counts and averages are cast because Postgres sends them as text otherwise.
// Reads from TIMINGS, and takes one parameter: the platform's slow limit
const LATENCY_COLUMNS = `
  count(*)::float8 as "count",
  percentile_cont(0.5) within group (order by duration_ms) as "p50Ms",
  percentile_cont(0.95) within group (order by duration_ms) as "p95Ms",
  percentile_cont(0.99) within group (order by duration_ms) as "p99Ms",
  max(duration_ms)::float8 as "maxMs",
  (count(*) filter (where duration_ms >= coalesce(l.slow_request_ms, ?)))::float8 as "slowCount",
  (count(*) filter (where flagged))::float8 as "flaggedCount",
  (count(*) filter (where status_code >= 500))::float8 as "errorCount",
  avg(duration_ms)::float8 as "avgMs",
  avg(db_ms)::float8 as "avgDbMs",
  avg(query_count)::float8 as "avgQueries"`;

// Each request with its endpoint's own limits, if it has any
const TIMINGS = `request_timing t
  left join endpoint_limit l on l.method = t.method and l.route = t.route`;

// Takes the bucket size twice
const BUCKET_COLUMN = `(floor(extract(epoch from created_at) / ?) * ?)::float8 as "bucket"`;

const NO_REQUESTS: LatencyDto = {
  count: 0,
  p50Ms: null,
  p95Ms: null,
  p99Ms: null,
  maxMs: null,
  slowCount: 0,
  flaggedCount: 0,
  errorCount: 0,
  avgMs: null,
  avgDbMs: null,
  avgQueries: null,
};

const NO_SAMPLES: ServerMeasures = {
  cpuPercent: null,
  memoryPercent: null,
  eventLoopDelayMs: null,
  dbPingMs: null,
  gradingRunning: null,
  gradingQueued: null,
};

interface Range {
  from: Date;
  to: Date;
}

function rangeOf(query: PerformanceRangeQueryDto): Range {
  const to = query.to ?? new Date();
  const from = query.from ?? new Date(to.getTime() - DAY_MS);
  if (from >= to) throw new BadRequestException('from must be before to');
  if (to.getTime() - from.getTime() > MAX_RANGE_DAYS * DAY_MS) {
    throw new BadRequestException(
      `The range can be at most ${MAX_RANGE_DAYS} days`,
    );
  }
  return { from, to };
}

/** One entry per interval of the range, with `empty` where nothing was recorded. */
function fillBuckets<T extends object>(
  rows: (T & BucketRow)[],
  empty: T,
  { from, to }: Range,
  seconds: number,
): (T & { at: Date })[] {
  const byStart = new Map<number, T>();
  for (const { bucket, ...rest } of rows) {
    byStart.set(bucket * 1000, { ...empty, ...rest });
  }
  return bucketStarts(from, to, seconds).map((at) => ({
    ...(byStart.get(at.getTime()) ?? empty),
    at,
  }));
}

/** Turns recorded request timings and server samples into the performance page's numbers. */
@Injectable()
export class AdminPerformanceService {
  constructor(
    private readonly em: EntityManager,
    private readonly loggingSettings: LoggingSettingsService,
    private readonly routeControllers: RouteControllers,
    private readonly gradingQueue: GradingQueueService,
  ) {}

  private select<T>(sql: string, params: unknown[]): Promise<T[]> {
    return this.em.fork().getConnection().execute<T[]>(sql, params);
  }

  async requests(
    query: RequestPerformanceQueryDto,
  ): Promise<RequestPerformanceDto> {
    const range = rangeOf(query);
    const { slowRequestMs } = await this.loggingSettings.get();
    const seconds = bucketSecondsFor(range.from, range.to);

    const where = ['created_at >= ?', 'created_at < ?'];
    const params: unknown[] = [range.from, range.to];
    if (query.method) {
      where.push('t.method = ?');
      params.push(query.method);
    }
    if (query.route) {
      where.push('t.route = ?');
      params.push(query.route);
    }
    const from = `from ${TIMINGS} where ${where.join(' and ')}`;
    const [[summary], rows, limits] = await Promise.all([
      this.select<LatencyDto>(`select ${LATENCY_COLUMNS} ${from}`, [
        slowRequestMs,
        ...params,
      ]),
      this.select<LatencyDto & BucketRow>(
        `select ${BUCKET_COLUMN}, ${LATENCY_COLUMNS} ${from} group by 1`,
        [seconds, seconds, slowRequestMs, ...params],
      ),
      query.method && query.route
        ? this.limitsOf(query.method, query.route)
        : null,
    ]);
    return {
      summary,
      bucketSeconds: seconds,
      buckets: fillBuckets(rows, NO_REQUESTS, range, seconds),
      slowRequestMs,
      limits,
    };
  }

  private async limitsOf(
    method: string,
    route: string,
  ): Promise<EndpointLimitsDto> {
    const limit = await this.em.fork().findOne(EndpointLimit, {
      method,
      route,
    });
    return {
      slowRequestMs: limit?.slowRequestMs ?? null,
      flagOverMs: limit?.flagOverMs ?? null,
    };
  }

  async updateLimits({
    method,
    route,
    slowRequestMs,
    flagOverMs,
  }: UpdateEndpointLimitsDto): Promise<EndpointLimitsDto> {
    if (this.routeControllers.labelFor(method, route) === null) {
      throw new BadRequestException(`There is no endpoint ${method} ${route}`);
    }
    const em = this.em.fork();
    if (slowRequestMs === null && flagOverMs === null) {
      await em.nativeDelete(EndpointLimit, { method, route });
    } else {
      await em.upsert(
        EndpointLimit,
        { method, route, slowRequestMs, flagOverMs },
        { onConflictFields: ['method', 'route'] },
      );
    }
    this.loggingSettings.clearCache();
    return { slowRequestMs, flagOverMs };
  }

  async endpoints(
    query: PerformanceRangeQueryDto,
  ): Promise<EndpointPerformanceDto[]> {
    const { from, to } = rangeOf(query);
    const platform = await this.loggingSettings.get();
    const rows = await this.select<
      Omit<EndpointPerformanceDto, 'controller' | 'limits'> & EndpointLimitsDto
    >(
      `select t.method, t.route, l.slow_request_ms as "slowRequestMs", l.flag_over_ms as "flagOverMs", sum(duration_ms)::float8 as "totalMs", ${LATENCY_COLUMNS}
       from ${TIMINGS} where created_at >= ? and created_at < ?
       group by t.method, t.route, l.slow_request_ms, l.flag_over_ms order by "totalMs" desc`,
      [platform.slowRequestMs, from, to],
    );
    return rows.map(({ slowRequestMs, flagOverMs, ...row }) => ({
      ...row,
      limits: { slowRequestMs, flagOverMs },
      controller: this.routeControllers.labelFor(row.method, row.route),
    }));
  }

  async server(query: PerformanceRangeQueryDto): Promise<ServerPerformanceDto> {
    const range = rangeOf(query);
    const seconds = bucketSecondsFor(range.from, range.to);
    const [redisReachable, rows] = await Promise.all([
      this.gradingQueue.queue.isReachable(REDIS_CHECK_MS),
      this.select<ServerMeasures & BucketRow>(
        `select ${BUCKET_COLUMN},
         avg(cpu_percent) as "cpuPercent",
         max(memory_percent) as "memoryPercent",
         max(event_loop_delay_ms) as "eventLoopDelayMs",
         max(db_ping_ms) as "dbPingMs",
         max(grading_running) as "gradingRunning",
         max(grading_queued) as "gradingQueued"
       from server_sample where created_at >= ? and created_at < ? group by 1`,
        [seconds, seconds, range.from, range.to],
      ),
    ]);
    return {
      redisReachable,
      bucketSeconds: seconds,
      buckets: fillBuckets(rows, NO_SAMPLES, range, seconds),
    };
  }
}
