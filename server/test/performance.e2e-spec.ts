import { setTimeout as delay } from 'node:timers/promises';
import { Controller, Get, INestApplication } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { App } from 'supertest/types';
import { createTestApp, TestApp } from './helpers/app';
import { Agent, anonymous, csrf, loginAs } from './helpers/auth';
import { seedUser } from './helpers/factories';
import { Public } from '../src/common/decorators/public.decorator';
import { Role } from '../src/users/enums/role.enum';
import { RequestLog } from '../src/logging/entities/request-log.entity';
import { LogWriter } from '../src/logging/logWriter.service';
import { EndpointLimit } from '../src/performance/entities/endpoint-limit.entity';
import { RequestTiming } from '../src/performance/entities/request-timing.entity';
import { ServerSampler } from '../src/performance/serverSampler.service';
import {
  EndpointPerformanceDto,
  RequestPerformanceDto,
  ServerPerformanceDto,
} from '../src/performance/dto/performance.dto';

const SLOW_MS = 150;
// The paused probe always takes well over FLAG_MS; the fast one can finish in under 1 ms
const FLAG_MS = 10;
const PAUSE_MS = 50;

@Controller('perf-probe')
@Public()
class PerfProbeController {
  constructor(private readonly em: EntityManager) {}

  @Get('fast')
  fast() {
    return { ok: true };
  }

  @Get('paused')
  async paused() {
    await delay(PAUSE_MS);
    return { ok: true };
  }

  @Get('slow/:id')
  async slow() {
    const connection = this.em.getConnection();
    // One slow query, then a query in a loop
    await connection.execute('select pg_sleep(?)', [(SLOW_MS + 50) / 1000]);
    for (let i = 0; i < 3; i++) await connection.execute('select ?::int', [i]);
    return { ok: true };
  }
}

describe('Performance (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let admin: Agent;
  let teacher: Agent;

  const saved = async () => {
    await ctx.app.get(LogWriter).flush();
    return ctx.orm.em.fork();
  };

  beforeAll(async () => {
    ctx = await createTestApp({ controllers: [PerfProbeController] });
    app = ctx.app;
    const em = ctx.orm.em.fork();
    const adminUser = await seedUser(em, Role.PLATFORM_ADMIN, 'perf.admin');
    const teacherUser = await seedUser(em, Role.TEACHER, 'perf.teacher');
    admin = await loginAs(app, adminUser.email);
    teacher = await loginAs(app, teacherUser.email);
    await admin
      .patch('/api/admin/logs/settings')
      .set('X-CSRF-Token', await csrf(admin))
      .send({ slowRequestMs: SLOW_MS })
      .expect(200);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('times every request but only logs slow ones, with their queries', async () => {
    const fast = await anonymous(app).get('/api/perf-probe/fast').expect(200);
    const slow = await anonymous(app).get('/api/perf-probe/slow/7').expect(200);

    const em = await saved();
    expect(
      await em.count(RequestTiming, { route: '/api/perf-probe/fast' }),
    ).toBe(1);
    const timing = await em.findOneOrFail(RequestTiming, {
      route: '/api/perf-probe/slow/:id',
    });
    expect(timing.queryCount).toBe(4);
    expect(timing.dbMs).toBeGreaterThanOrEqual(SLOW_MS);
    expect(timing.durationMs).toBeGreaterThanOrEqual(timing.dbMs);

    expect(
      await em.count(RequestLog, { requestId: fast.headers['x-request-id'] }),
    ).toBe(0);
    const row = await em.findOneOrFail(RequestLog, {
      requestId: slow.headers['x-request-id'],
    });
    const detail = await admin
      .get(`/api/admin/logs/requests/${row.id}`)
      .expect(200);
    expect(detail.body.queryCount).toBe(4);
    expect(detail.body.slowestQueries).toEqual([
      expect.objectContaining({ sql: 'select pg_sleep(?)', count: 1 }),
      expect.objectContaining({ sql: 'select ?::int', count: 3 }),
    ]);
  });

  it('lists the slowest recorded requests of one route', async () => {
    const res = await admin
      .get('/api/admin/logs/requests')
      .query({
        route: '/api/perf-probe/slow/:id',
        sort: 'slowest',
        minDurationMs: SLOW_MS,
      })
      .expect(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.nextCursor).toBeNull();
  });

  describe('endpoint limits', () => {
    const endpoint = { method: 'GET', route: '/api/perf-probe/paused' };
    const setLimits = async (agent: Agent, body: object) =>
      agent
        .put('/api/admin/performance/limits')
        .set('X-CSRF-Token', await csrf(agent))
        .send(body);
    const probe = () =>
      admin
        .get('/api/admin/performance/requests')
        .query(endpoint)
        .expect(200)
        .then((res): RequestPerformanceDto => res.body);

    it('flag and record requests of one endpoint, until removed', async () => {
      const set = await setLimits(admin, {
        ...endpoint,
        slowRequestMs: 60_000,
        flagOverMs: FLAG_MS,
      });
      expect(set.status).toBe(200);
      const flagLimits = { slowRequestMs: 60_000, flagOverMs: FLAG_MS };
      expect(set.body).toEqual(flagLimits);
      expect((await probe()).limits).toEqual(flagLimits);

      const requests = 3;
      for (let i = 0; i < requests; i++) {
        await anonymous(app).get(endpoint.route).expect(200);
      }
      const em = await saved();
      const flagged = await em.count(RequestTiming, {
        ...endpoint,
        flagged: true,
      });
      expect(flagged).toBe(requests);
      expect((await probe()).summary).toMatchObject({
        flaggedCount: flagged,
        slowCount: 0,
      });
      const logs = await admin
        .get('/api/admin/logs/requests')
        .query({ flagged: true })
        .expect(200);
      expect(logs.body.items).toHaveLength(flagged);
      expect(logs.body.items[0].flaggedOverMs).toBe(FLAG_MS);

      // Changing one keeps a single row, and clearing both removes it
      await setLimits(admin, { ...endpoint, ...flagLimits, flagOverMs: null });
      expect(await em.count(EndpointLimit, endpoint)).toBe(1);
      await setLimits(admin, {
        ...endpoint,
        slowRequestMs: null,
        flagOverMs: null,
      });
      expect(await em.count(EndpointLimit, endpoint)).toBe(0);
    });

    it('are checked, and for platform admins only', async () => {
      const limits = { slowRequestMs: null, flagOverMs: 500 };
      const cases = [
        { ...limits, method: 'GET', route: '/api/nothing' },
        { ...limits, ...endpoint, flagOverMs: 0 },
        { ...endpoint, flagOverMs: 500 },
      ];
      for (const body of cases) {
        expect((await setLimits(admin, body)).status).toBe(400);
      }
      const denied = await setLimits(teacher, { ...endpoint, ...limits });
      expect(denied.status).toBe(403);
    });
  });

  describe('percentiles', () => {
    // A quiet day long before the test, so only these rows count
    const day = new Date('2026-01-10T00:00:00.000Z');
    const range = {
      from: day.toISOString(),
      to: new Date(day.getTime() + 60 * 60 * 1000).toISOString(),
    };

    beforeAll(async () => {
      const em = ctx.orm.em.fork();
      // 1-100 ms in the first minute, and one failure ten minutes later
      await em.insertMany(RequestTiming, [
        ...Array.from({ length: 100 }, (_, i) => ({
          createdAt: day,
          method: 'GET',
          route: '/api/steps/:id',
          statusCode: 200,
          durationMs: i + 1,
          dbMs: 10,
          queryCount: 2,
        })),
        {
          createdAt: new Date(day.getTime() + 10 * 60 * 1000),
          method: 'POST',
          route: '/api/submissions',
          statusCode: 500,
          durationMs: 9000,
          dbMs: 0,
          queryCount: 0,
        },
      ]);
    });

    it('are worked out for one endpoint, overall and over time', async () => {
      const res = await admin
        .get('/api/admin/performance/requests')
        .query({ ...range, method: 'GET', route: '/api/steps/:id' })
        .expect(200);
      const body: RequestPerformanceDto = res.body;
      expect(body.summary).toMatchObject({
        count: 100,
        p50Ms: 50.5,
        maxMs: 100,
        slowCount: 0,
        errorCount: 0,
        avgDbMs: 10,
        avgQueries: 2,
      });
      expect(body.summary.p95Ms).toBeCloseTo(95.05);
      expect(body.summary.p99Ms).toBeCloseTo(99.01);
      expect(body.bucketSeconds).toBe(60);
      expect(body.buckets).toHaveLength(60);
      expect(body.buckets[0]).toMatchObject({ at: range.from, count: 100 });
      expect(body.buckets[1]).toMatchObject({ count: 0, p99Ms: null });
    });

    it('are worked out per endpoint, most total time first', async () => {
      const res = await admin
        .get('/api/admin/performance/endpoints')
        .query(range)
        .expect(200);
      const body: EndpointPerformanceDto[] = res.body;
      expect(body).toMatchObject([
        {
          method: 'POST',
          route: '/api/submissions',
          controller: 'Submissions',
          totalMs: 9000,
          slowCount: 1,
          errorCount: 1,
        },
        {
          method: 'GET',
          route: '/api/steps/:id',
          controller: 'Steps',
          totalMs: 5050,
          count: 100,
        },
      ]);
    });

    it('are empty, not an error, when nothing was recorded', async () => {
      const res = await admin
        .get('/api/admin/performance/requests')
        .query({ ...range, route: '/api/nothing' })
        .expect(200);
      const body: RequestPerformanceDto = res.body;
      expect(body.summary).toMatchObject({ count: 0, p99Ms: null });
    });
  });

  it('samples how busy the server is', async () => {
    await ctx.app.get(ServerSampler).sample();
    const res = await admin.get('/api/admin/performance/server').expect(200);
    const body: ServerPerformanceDto = res.body;
    expect(body.redisReachable).toBe(true);
    const sampled = body.buckets.filter((bucket) => bucket.dbPingMs !== null);
    expect(sampled).toHaveLength(1);
    expect(sampled[0].gradingRunning).toBe(0);
    expect(sampled[0].memoryPercent).toBeGreaterThan(0);
  });

  it("doesn't time reading the performance page itself", async () => {
    const em = await saved();
    expect(
      await em.count(RequestTiming, {
        method: 'GET',
        route: { $like: '/api/admin/performance%' },
      }),
    ).toBe(0);
  });

  it('is for platform admins only, and checks the range', async () => {
    for (const name of ['requests', 'endpoints', 'server']) {
      await teacher.get(`/api/admin/performance/${name}`).expect(403);
      await admin
        .get(`/api/admin/performance/${name}`)
        .query({ from: '2026-02-01', to: '2026-01-01' })
        .expect(400);
    }
  });
});
