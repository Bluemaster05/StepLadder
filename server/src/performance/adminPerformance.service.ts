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
import { MIN_DATE } from '../common/validation/decorators';

// Redis usually answers in a millisecond, and the page waits for this
const REDIS_CHECK_MS = 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

type ServerMeasures = Omit<ServerBucketDto, 'at'>;
interface BucketRow {
  // Seconds since 1970
  bucket: number;
}

/** A percentile of "ranked" below, exactly as percentile_cont works it out. */
function percentileSql(fraction: number): string {
  // The percentile is usually between two requests, counting from 0
  const position = `${fraction} * ("total" - 1)`;
  const at = (index: string) =>
    `min(duration_ms) filter (where "up_to" > ${index})`;
  const lower = at(`floor(${position})`);
  const upper = at(`ceil(${position})`);
  const between = `max(${position} - floor(${position}))`;
  return `(${lower} + ${between} * (${upper} - ${lower}))::float8`;
}

/**
 * Whether a request reached its endpoint's slow limit, or the platform's when it has none.
 * Limits are written into the condition because joining their table makes Postgres expect far
 * more groups than there are, and sort every request on disk.
 */
function slowCondition(
  limits: EndpointLimit[],
  platformMs: number,
): { sql: string; params: unknown[] } {
  const own = limits.flatMap(({ method, route, slowRequestMs }) =>
    typeof slowRequestMs === 'number' ? [{ method, route, slowRequestMs }] : [],
  );
  if (own.length === 0)
    return { sql: 'duration_ms >= ?', params: [platformMs] };
  // Most requests are faster than every limit, so they skip looking for their own
  const lowest = Math.min(platformMs, ...own.map((l) => l.slowRequestMs));
  return {
    sql: `duration_ms >= ? and duration_ms >= case ${own
      .map(() => 'when method = ? and route = ? then ?::int')
      .join(' ')} else ?::int end`,
    params: [
      lowest,
      ...own.flatMap((l) => [l.method, l.route, l.slowRequestMs]),
      platformMs,
    ],
  };
}

/**
 * How long requests took, per group (all together without any). Takes the parameters of
 * `groupBy`, then `slow` (see slowCondition), then `where`.
 *
 * Requests are first counted per duration. Durations are whole milliseconds, so that leaves
 * few rows to sort for the percentiles however many requests there were; sorting a month of
 * requests is slow. "materialized" keeps Postgres from sorting them all anyway, to have the
 * counted rows in order. Counts and averages are cast because Postgres sends them as text otherwise.
 */
function latencySql(
  slow: string,
  where: string,
  groupBy: Record<string, string> = {},
  extraColumns: string[] = [],
): string {
  const names = Object.keys(groupBy).map((name) => `"${name}"`);
  const list = (items: string[]) => items.map((item) => `${item}, `).join('');
  const partition = names.length > 0 ? `partition by ${names.join(', ')}` : '';
  return `
    with "counted" as materialized (
      select ${list(Object.entries(groupBy).map(([name, sql]) => `${sql} as "${name}"`))}duration_ms,
        count(*) as "requests",
        count(*) filter (where ${slow}) as "slow",
        count(*) filter (where flagged) as "flagged",
        count(*) filter (where status_code >= 500) as "errors",
        sum(db_ms) as "db_ms",
        sum(query_count) as "queries"
      from request_timing
      where ${where}
      group by ${list(names.map((_, i) => String(i + 1)))}duration_ms
    ), "ranked" as (
      select *,
        (sum("requests") over (${partition} order by duration_ms))::float8 as "up_to",
        (sum("requests") over (${partition}))::float8 as "total"
      from "counted"
    )
    select ${list([...names, ...extraColumns])}
      coalesce(sum("requests"), 0)::float8 as "count",
      ${percentileSql(0.5)} as "p50Ms",
      ${percentileSql(0.95)} as "p95Ms",
      ${percentileSql(0.99)} as "p99Ms",
      max(duration_ms)::float8 as "maxMs",
      coalesce(sum("slow"), 0)::float8 as "slowCount",
      coalesce(sum("flagged"), 0)::float8 as "flaggedCount",
      coalesce(sum("errors"), 0)::float8 as "errorCount",
      (sum(duration_ms * "requests") / sum("requests"))::float8 as "avgMs",
      (sum("db_ms") / sum("requests"))::float8 as "avgDbMs",
      (sum("queries") / sum("requests"))::float8 as "avgQueries"
    from "ranked"
    ${names.length > 0 ? `group by ${names.join(', ')}` : ''}`;
}

// When the chart interval a request is in started. Takes the interval's length in seconds
const BUCKET_START = `date_bin(? * interval '1 second', created_at, 'epoch')`;

const LATENCY_NAMES =
  '"count", "p50Ms", "p95Ms", "p99Ms", "maxMs", "slowCount", "flaggedCount", "errorCount", "avgMs", "avgDbMs", "avgQueries"';

// For server samples, which there are few of. Takes the bucket size twice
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
  const from =
    query.from ?? new Date(Math.max(to.getTime() - DAY_MS, MIN_DATE.getTime()));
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
      where.push('method = ?');
      params.push(query.method);
    }
    if (query.route) {
      where.push('route = ?');
      params.push(query.route);
    }
    const slow = await this.slow(slowRequestMs);
    const [[summary], rows, limits] = await Promise.all([
      this.select<LatencyDto>(latencySql(slow.sql, where.join(' and ')), [
        ...slow.params,
        ...params,
      ]),
      this.select<LatencyDto & BucketRow>(
        `select extract(epoch from "start")::float8 as "bucket", ${LATENCY_NAMES}
        from (${latencySql(slow.sql, where.join(' and '), { start: BUCKET_START })}) b`,
        [seconds, ...slow.params, ...params],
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

  private async slow(platformMs: number) {
    const limits = await this.em.fork().find(EndpointLimit, {});
    return slowCondition(limits, platformMs);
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
    const { slowRequestMs } = await this.loggingSettings.get();
    const slow = await this.slow(slowRequestMs);
    type Row = Omit<EndpointPerformanceDto, 'controller' | 'limits'> &
      EndpointLimitsDto;
    const sql = `select e.*, l.slow_request_ms as "slowRequestMs", l.flag_over_ms as "flagOverMs"
      from (${latencySql(
        slow.sql,
        'created_at >= ? and created_at < ?',
        { method: 'method', route: 'route' },
        ['sum(duration_ms * "requests")::float8 as "totalMs"'],
      )}) e
      left join endpoint_limit l on l.method = e.method and l.route = e.route
      order by "totalMs" desc`;
    const rows = await this.em.fork().transactional(async (em) => {
      // Postgres expects far more kinds of request than there are, and with its usual few MB
      // it would sort them all on disk instead of counting them in memory
      await em.execute(`set local work_mem = '32MB'`);
      return em.execute<Row[]>(sql, [...slow.params, from, to]);
    });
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
