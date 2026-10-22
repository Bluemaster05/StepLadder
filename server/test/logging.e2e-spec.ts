import {
  Controller,
  Get,
  INestApplication,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { App } from 'supertest/types';
import { createTestApp, TestApp } from './helpers/app';
import { Agent, anonymous, csrf, loginAs, TEST_PASSWORD } from './helpers/auth';
import {
  seedAssignment,
  seedCourse,
  seedLookupTypes,
  seedSolution,
  seedStep,
  seedSubmission,
  seedUser,
} from './helpers/factories';
import { Public } from '../src/common/decorators/public.decorator';
import { Role } from '../src/users/enums/role.enum';
import { User } from '../src/users/entities/user.entity';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { GradingStatusEnum } from '../src/submissions/enums/gradingStatus.enum';
import { GradingRun } from '../src/grading-runs/entities/grading-run.entity';
import { GradingQueueService } from '../src/submissions/grading-queue.service';
import { AppLog } from '../src/logging/entities/app-log.entity';
import { RequestLog } from '../src/logging/entities/request-log.entity';
import { LogLevelEnum } from '../src/logging/enums/logLevel.enum';
import { LogSourceEnum } from '../src/logging/enums/logSource.enum';
import { RequestLogModeEnum } from '../src/logging/enums/requestLogMode.enum';
import { LogWriter } from '../src/logging/logWriter.service';
import { REDACTED } from '../src/logging/redact';
import { pruneOldLogs } from '../src/logging/logRetention';

@Controller('log-probe')
@Public()
class LogProbeController {
  private readonly logger = new Logger('LogProbe');

  @Get('crash')
  crash() {
    throw new Error('probe crashed');
  }

  @Get('unavailable')
  unavailable() {
    throw new InternalServerErrorException('probe is unavailable');
  }

  @Get('warn')
  warn() {
    this.logger.warn('probe is uneasy');
    return { ok: true };
  }
}

describe('Logging (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let admin: Agent;
  let teacher: Agent;
  let teacherUser: User;

  const saved = async () => {
    await ctx.app.get(LogWriter).flush();
    return ctx.orm.em.fork();
  };

  const setMode = async (requestLogMode: RequestLogModeEnum) => {
    await admin
      .patch('/api/admin/logs/settings')
      .set('X-CSRF-Token', await csrf(admin))
      .send({ requestLogMode })
      .expect(200);
  };

  beforeAll(async () => {
    ctx = await createTestApp({ controllers: [LogProbeController] });
    app = ctx.app;
    const em = ctx.orm.em.fork();
    const adminUser = await seedUser(em, Role.PLATFORM_ADMIN, 'logs.admin');
    teacherUser = await seedUser(em, Role.TEACHER, 'logs.teacher');
    admin = await loginAs(app, adminUser.email);
    teacher = await loginAs(app, teacherUser.email);
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe('in ERRORS mode (the default)', () => {
    it('records a request that crashed, with the error and its stack', async () => {
      const res = await anonymous(app).get('/api/log-probe/crash').expect(500);
      expect(res.body).toEqual({
        statusCode: 500,
        message: 'Internal server error',
      });
      const requestId = res.headers['x-request-id'];
      expect(requestId).toEqual(expect.any(String));

      const em = await saved();
      const row = await em.findOneOrFail(RequestLog, { requestId });
      expect(row).toMatchObject({
        method: 'GET',
        path: '/api/log-probe/crash',
        route: '/api/log-probe/crash',
        statusCode: 500,
        errorName: 'Error',
        errorMessage: 'probe crashed',
        errorCount: 1,
      });
      expect(row.responseBody).toContain('Internal server error');

      const logs = await em.find(AppLog, { requestId });
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({
        level: LogLevelEnum.ERROR,
        source: LogSourceEnum.API,
        context: 'ExceptionsHandler',
        message: 'Error: probe crashed',
      });
      expect(logs[0].stack).toContain('probe crashed');
      expect(logs[0].meta).toEqual({ request: 'GET /api/log-probe/crash' });
    });

    it('keeps the body of an explicit 5xx', async () => {
      const res = await anonymous(app)
        .get('/api/log-probe/unavailable')
        .expect(500);
      expect(res.body.message).toBe('probe is unavailable');
      const em = await saved();
      const row = await em.findOneOrFail(RequestLog, {
        requestId: res.headers['x-request-id'],
      });
      expect(row.errorName).toBe('InternalServerErrorException');
    });

    it('records a request that logged a warning only if it also failed', async () => {
      const res = await anonymous(app).get('/api/log-probe/warn').expect(200);
      const requestId = res.headers['x-request-id'];
      const em = await saved();
      expect(await em.count(RequestLog, { requestId })).toBe(0);
      const log = await em.findOneOrFail(AppLog, { requestId });
      expect(log).toMatchObject({
        level: LogLevelEnum.WARN,
        context: 'LogProbe',
        message: 'probe is uneasy',
      });
    });

    it("doesn't record successful requests or client errors", async () => {
      const ok = await teacher.get('/api/auth/profile');
      const missing = await teacher.get('/api/admin/logs/requests').expect(403);
      const em = await saved();
      for (const res of [ok, missing]) {
        const requestId = res.headers['x-request-id'];
        expect(await em.count(RequestLog, { requestId })).toBe(0);
        expect(await em.count(AppLog, { requestId })).toBe(0);
      }
    });
  });

  describe('in ALL mode', () => {
    beforeAll(async () => {
      await setMode(RequestLogModeEnum.ALL);
    });

    afterAll(async () => {
      await setMode(RequestLogModeEnum.ERRORS);
    });

    it('records every request with who made it, and redacts secrets', async () => {
      const agent = anonymous(app);
      const login = await agent
        .post('/api/auth/login')
        .send({ email: teacherUser.email, password: TEST_PASSWORD })
        .expect(201);
      const em = await saved();
      const row = await em.findOneOrFail(RequestLog, {
        requestId: login.headers['x-request-id'],
      });
      expect(row.statusCode).toBe(201);
      expect(JSON.parse(row.requestBody ?? '{}')).toEqual({
        email: teacherUser.email,
        password: REDACTED,
      });
      expect(row.requestBody).not.toContain(TEST_PASSWORD);

      const tokenRes = await teacher.get('/api/auth/csrf-token').expect(200);
      const me = await teacher.get('/api/auth/profile');
      const em2 = await saved();
      const meRow = await em2.findOneOrFail(
        RequestLog,
        { requestId: me.headers['x-request-id'] },
        { populate: ['user'] },
      );
      expect(meRow.user?.id).toBe(teacherUser.id);
      expect(meRow).toMatchObject({
        userEmail: teacherUser.email,
        userRoles: [Role.TEACHER],
      });
      expect(meRow.requestHeaders?.cookie).toBe(REDACTED);
      expect(meRow.responseBody).toContain(teacherUser.email);

      const csrfRow = await em2.findOneOrFail(RequestLog, {
        requestId: tokenRes.headers['x-request-id'],
      });
      expect(JSON.parse(csrfRow.responseBody ?? '{}')).toEqual({
        token: REDACTED,
      });
    });

    it("doesn't record reading the logs, but does record changing settings", async () => {
      const read = await admin.get('/api/admin/logs/app').expect(200);
      const em = await saved();
      expect(
        await em.count(RequestLog, { requestId: read.headers['x-request-id'] }),
      ).toBe(0);
      expect(
        await em.count(RequestLog, {
          method: 'PATCH',
          path: '/api/admin/logs/settings',
        }),
      ).toBeGreaterThan(0);
    });
  });

  describe('admin endpoints', () => {
    it('are for platform admins only', async () => {
      await teacher.get('/api/admin/logs/requests').expect(403);
      await teacher.get('/api/admin/logs/app').expect(403);
      await teacher.get('/api/admin/logs/settings').expect(403);
      await anonymous(app).get('/api/admin/logs/requests').expect(401);
    });

    it('lists failed requests and shows a request with its logs', async () => {
      const crash = await anonymous(app).get('/api/log-probe/crash');
      await ctx.app.get(LogWriter).flush();

      const list = await admin
        .get('/api/admin/logs/requests')
        .query({ status: '5xx', path: 'log-probe/crash' })
        .expect(200);
      expect(list.body.items.length).toBeGreaterThan(0);
      for (const item of list.body.items) {
        expect(item.statusCode).toBeGreaterThanOrEqual(500);
      }
      const item = list.body.items.find(
        (row: { requestId: string }) =>
          row.requestId === crash.headers['x-request-id'],
      );
      expect(item).toBeDefined();

      const detail = await admin
        .get(`/api/admin/logs/requests/${item.id}`)
        .expect(200);
      expect(detail.body.logs).toHaveLength(1);
      expect(detail.body.logs[0]).toMatchObject({
        level: LogLevelEnum.ERROR,
        requestRecorded: true,
      });
    });

    it('filters app logs and pages them', async () => {
      const warnings = await admin
        .get('/api/admin/logs/app')
        .query({ level: LogLevelEnum.WARN })
        .expect(200);
      expect(warnings.body.items.length).toBeGreaterThan(0);
      for (const item of warnings.body.items) {
        expect(item.level).toBe(LogLevelEnum.WARN);
      }

      const first = await admin
        .get('/api/admin/logs/app')
        .query({ limit: 1 })
        .expect(200);
      expect(first.body.items).toHaveLength(1);
      expect(first.body.nextCursor).toBe(first.body.items[0].id);
      const second = await admin
        .get('/api/admin/logs/app')
        .query({ limit: 1, cursor: first.body.nextCursor })
        .expect(200);
      expect(second.body.items[0].id).toBeLessThan(first.body.items[0].id);

      const detail = await admin
        .get(`/api/admin/logs/app/${first.body.items[0].id}`)
        .expect(200);
      expect(detail.body).toHaveProperty('stack');
    });

    it('validates the settings', async () => {
      const token = await csrf(admin);
      await admin
        .patch('/api/admin/logs/settings')
        .set('X-CSRF-Token', token)
        .send({ logRetentionDays: 0 })
        .expect(400);
      await admin
        .patch('/api/admin/logs/settings')
        .set('X-CSRF-Token', token)
        .send({ requestLogMode: 'SOME' })
        .expect(400);
      const res = await admin
        .patch('/api/admin/logs/settings')
        .set('X-CSRF-Token', token)
        .send({ logRetentionDays: 14 })
        .expect(200);
      expect(res.body).toEqual({
        requestLogMode: RequestLogModeEnum.ERRORS,
        logRetentionDays: 14,
      });
    });
  });

  it('tags a queued grading job and its run with the request that queued it', async () => {
    const em = ctx.orm.em.fork();
    const types = await seedLookupTypes(em);
    const owner = await em.findOneOrFail(User, teacherUser.id);
    const course = await seedCourse(em, owner);
    const assignment = await seedAssignment(em, course);
    const step = await seedStep(
      em,
      assignment,
      {
        gradingType: types.grading[GradingTypeEnum.AUTOGRADE],
        submissionType: types.submission[SubmissionTypeEnum.PlainText],
      },
      { gradingFileName: 'grader.zip' },
    );
    const student = await seedUser(em, Role.STUDENT, 'logs.student');
    const solution = await seedSolution(em, student, step);
    const submission = await seedSubmission(em, solution, {
      status: GradingStatusEnum.GRADED,
    });

    const res = await teacher
      .post(`/api/submissions/${submission.id}/regrade`)
      .set('X-CSRF-Token', await csrf(teacher))
      .expect(201);
    const requestId = res.headers['x-request-id'];

    const run = await ctx.orm.em
      .fork()
      .findOneOrFail(GradingRun, { submission: submission.id });
    expect(run.requestId).toBe(requestId);
    const job = await app
      .get(GradingQueueService)
      .queue.getJob(run.jobId ?? '');
    expect(job?.data.requestId).toBe(requestId);
  });

  it('saves a batch even when Postgres rejects one of its rows', async () => {
    const writer = ctx.app.get(LogWriter);
    const base = {
      createdAt: new Date(),
      level: LogLevelEnum.ERROR,
      source: LogSourceEnum.API,
      processId: 'test:1',
    };
    writer.writeAppLog({ ...base, message: 'batch neighbour' });
    writer.writeAppLog({ ...base, message: 'has a NUL\u0000 in it' });
    writer.writeAppLog({
      ...base,
      message: 'NUL in its meta',
      meta: { params: ['a\u0000b'] },
    });
    await writer.flush();

    const em = ctx.orm.em.fork();
    expect(await em.count(AppLog, { message: 'batch neighbour' })).toBe(1);
    expect(await em.count(AppLog, { message: 'has a NUL in it' })).toBe(1);
    const metaRow = await em.findOneOrFail(AppLog, {
      message: 'NUL in its meta',
    });
    expect(metaRow.meta).toEqual({ params: ['ab'] });
  });

  it('deletes logs older than the retention', async () => {
    const em = ctx.orm.em.fork();
    const old = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
    await em.insertMany(AppLog, [
      {
        createdAt: old,
        level: LogLevelEnum.ERROR,
        source: LogSourceEnum.WORKER,
        message: 'ancient',
        processId: 'test:1',
      },
    ]);
    await em.insertMany(RequestLog, [
      {
        requestId: '00000000-0000-4000-8000-000000000000',
        createdAt: old,
        method: 'GET',
        path: '/api/ancient',
        statusCode: 500,
        durationMs: 1,
      },
    ]);
    const before = await em.count(AppLog, {});

    // Retention is 14 days after the settings test above
    const deleted = await pruneOldLogs(ctx.orm.em.fork());
    expect(deleted).toEqual({ appLogs: 1, requestLogs: 1 });
    expect(await em.count(AppLog, { message: 'ancient' })).toBe(0);
    expect(await em.count(AppLog, {})).toBe(before - 1);
  });
});
