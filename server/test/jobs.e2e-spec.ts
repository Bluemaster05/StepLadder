import { promises as fs } from 'fs';
import * as path from 'path';
import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { createTestApp, TestApp } from './helpers/app';
import { Agent, csrf, loginAs } from './helpers/auth';
import {
  seedAssignment,
  seedCourse,
  seedLookupTypes,
  seedStep,
  seedUser,
} from './helpers/factories';
import { Role } from '../src/users/enums/role.enum';
import { User } from '../src/users/entities/user.entity';
import { AppLog } from '../src/logging/entities/app-log.entity';
import { RequestLog } from '../src/logging/entities/request-log.entity';
import { RequestTiming } from '../src/performance/entities/request-timing.entity';
import { ServerSample } from '../src/performance/entities/server-sample.entity';
import { LogLevelEnum } from '../src/logging/enums/logLevel.enum';
import { LogSourceEnum } from '../src/logging/enums/logSource.enum';
import { PlatformJob } from '../src/jobs/entities/platform-job.entity';
import { JobRun } from '../src/jobs/entities/job-run.entity';
import { JobRunStatusEnum } from '../src/jobs/enums/jobRunStatus.enum';
import { JobRunTriggerEnum } from '../src/jobs/enums/jobRunTrigger.enum';
import { JobRunner, STALE_CLAIM_MS } from '../src/jobs/jobRunner.service';
import { PruneOldLogsJob } from '../src/jobs/definitions/pruneOldLogs.job';
import { PruneExpiredSessionsJob } from '../src/jobs/definitions/pruneExpiredSessions.job';
import { PruneArchivedSubmissionFilesJob } from '../src/jobs/definitions/pruneArchivedSubmissionFiles.job';
import { getSubmissionsDir } from '../src/common/functions/storagePaths';
import { Solution } from '../src/submissions/entities/solution.entity';
import { Submission } from '../src/submissions/entities/submission.entity';
import { GradingStatusEnum } from '../src/submissions/enums/gradingStatus.enum';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { RefreshToken } from '../src/auth/entities/refresh-token.entity';
import {
  JobRunDto,
  JobRunListResponseDto,
  PlatformJobDto,
} from '../src/jobs/dto/jobs.dto';

const KEY = 'prune-old-logs';
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

describe('Platform jobs (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let admin: Agent;
  let teacher: Agent;
  let adminUser: User;
  let runner: JobRunner;
  let pruneJob: PruneOldLogsJob;

  const row = () => ctx.orm.em.fork().findOneOrFail(PlatformJob, { key: KEY });
  const runs = () =>
    ctx.orm.em.fork().find(JobRun, { jobKey: KEY }, { orderBy: { id: 'asc' } });
  const setRow = (data: Partial<PlatformJob>) =>
    ctx.orm.em.fork().nativeUpdate(PlatformJob, { key: KEY }, data);

  // A job run that stays running until release() is called
  const blockRun = () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.spyOn(pruneJob, 'run').mockImplementationOnce(async () => {
      await gate;
      return {
        appLogs: 0,
        requestLogs: 0,
        requestTimings: 0,
        serverSamples: 0,
        jobRuns: 0,
        agentCalls: 0,
      };
    });
    return release;
  };

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    runner = app.get(JobRunner);
    pruneJob = app.get(PruneOldLogsJob);
    const em = ctx.orm.em.fork();
    adminUser = await seedUser(em, Role.PLATFORM_ADMIN, 'jobs.admin');
    const teacherUser = await seedUser(em, Role.TEACHER, 'jobs.teacher');
    admin = await loginAs(app, adminUser.email);
    teacher = await loginAs(app, teacherUser.email);
  });

  beforeEach(async () => {
    vi.restoreAllMocks();
    await ctx.orm.em.fork().nativeDelete(JobRun, {});
    await setRow({
      enabled: true,
      everyMinutes: pruneJob.defaultEveryMinutes,
      nextRunAt: new Date(Date.now() + DAY_MS),
      cron: null,
      timezone: null,
      runningSince: null,
      heartbeatAt: null,
    });
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe('admin endpoints', () => {
    it('lists the jobs with their schedule', async () => {
      const res = await admin.get('/api/admin/jobs').expect(200);
      // Every job is listed; these two are checked in detail
      expect(res.body).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            key: KEY,
            name: 'Delete old logs',
            enabled: true,
            everyMinutes: 360,
            defaultEveryMinutes: 360,
            runningSince: null,
            lastRun: null,
          }),
          expect.objectContaining({
            key: 'prune-grader-images',
            name: 'Remove unused grader images',
            enabled: true,
            everyMinutes: 24 * 60,
          }),
        ]),
      );
    });

    it('is only for platform admins', async () => {
      await teacher.get('/api/admin/jobs').expect(403);
      await teacher.get(`/api/admin/jobs/${KEY}/runs`).expect(403);
      await teacher
        .post(`/api/admin/jobs/${KEY}/run`)
        .set('X-CSRF-Token', await csrf(teacher))
        .expect(403);
      await teacher
        .patch(`/api/admin/jobs/${KEY}`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send({ enabled: false })
        .expect(403);
      expect((await row()).enabled).toBe(true);
    });

    it('returns 404 for a job that does not exist', async () => {
      await admin.get('/api/admin/jobs/nope').expect(404);
      await admin.get('/api/admin/jobs/nope/runs').expect(404);
      await admin
        .post('/api/admin/jobs/nope/run')
        .set('X-CSRF-Token', await csrf(admin))
        .expect(404);
    });

    it('runs a job now and records who started it', async () => {
      const res = await admin
        .post(`/api/admin/jobs/${KEY}/run`)
        .set('X-CSRF-Token', await csrf(admin))
        .expect(202);
      expect(res.body).toMatchObject({
        jobKey: KEY,
        trigger: JobRunTriggerEnum.MANUAL,
        status: JobRunStatusEnum.RUNNING,
        triggeredByEmail: adminUser.email,
      });
      await runner.whenIdle();

      const job = (await admin.get(`/api/admin/jobs/${KEY}`).expect(200))
        .body as PlatformJobDto;
      expect(job.runningSince).toBeNull();
      expect(job.lastRun).toMatchObject({
        id: (res.body as JobRunDto).id,
        status: JobRunStatusEnum.SUCCEEDED,
        result: { appLogs: 0, requestLogs: 0, jobRuns: 0 },
        error: null,
      });
      // The schedule restarts from this run
      const finishedAt = new Date(job.lastRun!.finishedAt!).getTime();
      expect(new Date(job.nextRunAt).getTime()).toBe(
        finishedAt + 360 * MINUTE_MS,
      );
    });

    it('refuses to start a job that is already running', async () => {
      const release = blockRun();
      await admin
        .post(`/api/admin/jobs/${KEY}/run`)
        .set('X-CSRF-Token', await csrf(admin))
        .expect(202);
      const job = await admin.get(`/api/admin/jobs/${KEY}`).expect(200);
      expect((job.body as PlatformJobDto).runningSince).not.toBeNull();

      await admin
        .post(`/api/admin/jobs/${KEY}/run`)
        .set('X-CSRF-Token', await csrf(admin))
        .expect(409);
      release();
      await runner.whenIdle();
      expect(await runs()).toHaveLength(1);
      expect((await row()).runningSince).toBeNull();
    });

    it('records a failed run with its error', async () => {
      vi.spyOn(pruneJob, 'run').mockRejectedValueOnce(new Error('disk full'));
      await admin
        .post(`/api/admin/jobs/${KEY}/run`)
        .set('X-CSRF-Token', await csrf(admin))
        .expect(202);
      await runner.whenIdle();

      const [run] = await runs();
      expect(run.status).toBe(JobRunStatusEnum.FAILED);
      expect(run.error).toContain('disk full');
      expect(run.result).toBeNull();
      expect((await row()).runningSince).toBeNull();
    });

    it('pages through runs, newest first', async () => {
      for (let i = 0; i < 3; i++) {
        await runner.runNow(KEY, {
          id: adminUser.id,
          email: adminUser.email,
          roles: adminUser.roles,
        });
        await runner.whenIdle();
      }
      const all = await runs();
      const first = await admin
        .get(`/api/admin/jobs/${KEY}/runs?pageSize=2`)
        .expect(200);
      expect(first.body).toMatchObject({ page: 1, pageSize: 2, totalPages: 2 });
      const idsOf = (body: unknown) =>
        (body as JobRunListResponseDto).items.map((r) => r.id);
      expect(idsOf(first.body)).toEqual([all[2].id, all[1].id]);
      const second = await admin
        .get(`/api/admin/jobs/${KEY}/runs?page=2&pageSize=2`)
        .expect(200);
      expect(idsOf(second.body)).toEqual([all[0].id]);
    });

    it('keeps the next run a running job will set when its schedule changes', async () => {
      const release = blockRun();
      await runner.runNow(KEY, {
        id: adminUser.id,
        email: adminUser.email,
        roles: adminUser.roles,
      });
      await admin
        .patch(`/api/admin/jobs/${KEY}`)
        .set('X-CSRF-Token', await csrf(admin))
        .send({ everyMinutes: 60 })
        .expect(200);
      release();
      await runner.whenIdle();

      const [run] = await runs();
      // Finishing the run counts the new schedule from its end
      expect((await row()).nextRunAt.getTime()).toBe(
        run.finishedAt!.getTime() + 60 * MINUTE_MS,
      );
    });

    it('changes the schedule, counting from the last run', async () => {
      await runner.runNow(KEY, {
        id: adminUser.id,
        email: adminUser.email,
        roles: adminUser.roles,
      });
      await runner.whenIdle();
      const [run] = await runs();

      const res = await admin
        .patch(`/api/admin/jobs/${KEY}`)
        .set('X-CSRF-Token', await csrf(admin))
        .send({ everyMinutes: 60, enabled: false })
        .expect(200);
      expect(res.body).toMatchObject({ everyMinutes: 60, enabled: false });
      expect(new Date((res.body as PlatformJobDto).nextRunAt).getTime()).toBe(
        run.finishedAt!.getTime() + 60 * MINUTE_MS,
      );
    });

    it('runs on a cron schedule in its timezone', async () => {
      const res = await admin
        .patch(`/api/admin/jobs/${KEY}`)
        .set('X-CSRF-Token', await csrf(admin))
        .send({ cron: ' 0   15 * * * ', timezone: 'America/Chicago' })
        .expect(200);
      const job = res.body as PlatformJobDto;
      expect(job).toMatchObject({
        cron: '0 15 * * *',
        timezone: 'America/Chicago',
      });
      // Every upcoming run is 3 PM Chicago time, a day apart
      expect(job.upcomingRuns).toHaveLength(3);
      for (const run of job.upcomingRuns) {
        const chicago = new Date(run).toLocaleString('en-US', {
          timeZone: 'America/Chicago',
          hour: 'numeric',
          minute: '2-digit',
        });
        expect(chicago).toBe('3:00 PM');
      }
      expect(job.upcomingRuns[0]).toBe(job.nextRunAt);
      expect(new Date(job.nextRunAt).getTime()).toBeGreaterThan(Date.now());

      // After a run, the next one is the next 3 PM, not an interval later
      await runner.runNow(KEY, {
        id: adminUser.id,
        email: adminUser.email,
        roles: adminUser.roles,
      });
      await runner.whenIdle();
      expect((await row()).nextRunAt.toISOString()).toBe(
        new Date(job.nextRunAt).toISOString(),
      );
    });

    it('goes back to an interval when everyMinutes is sent', async () => {
      await setRow({ cron: '0 15 * * *', timezone: 'UTC' });
      const res = await admin
        .patch(`/api/admin/jobs/${KEY}`)
        .set('X-CSRF-Token', await csrf(admin))
        .send({ everyMinutes: 60 })
        .expect(200);
      expect(res.body).toMatchObject({
        everyMinutes: 60,
        cron: null,
        timezone: null,
      });
    });

    it('waits for the next cron time when a cron job is turned back on', async () => {
      await setRow({
        cron: '0 15 * * *',
        timezone: 'UTC',
        enabled: false,
        nextRunAt: new Date(Date.now() - DAY_MS),
      });
      const res = await admin
        .patch(`/api/admin/jobs/${KEY}`)
        .set('X-CSRF-Token', await csrf(admin))
        .send({ enabled: true })
        .expect(200);
      const nextRunAt = new Date((res.body as PlatformJobDto).nextRunAt);
      expect(nextRunAt.getTime()).toBeGreaterThan(Date.now());
      expect(nextRunAt.getUTCHours()).toBe(15);
    });

    it.each([
      [{ cron: '0 15 * *' }, '5 fields'],
      [{ cron: '0 25 * * *' }, "isn't valid"],
      [{ cron: '*/5 * * * *' }, 'every 15 minutes'],
      [{ cron: '0 15 * * *', timezone: 'Mars/Olympus' }, "isn't a timezone"],
      [{ cron: '0 15 * * *', everyMinutes: 60 }, 'not both'],
      [{ timezone: 'UTC' }, 'only used with a cron'],
    ])('rejects %j', async (body, message) => {
      const res = await admin
        .patch(`/api/admin/jobs/${KEY}`)
        .set('X-CSRF-Token', await csrf(admin))
        .send(body)
        .expect(400);
      expect((res.body as { message: string }).message).toContain(message);
      expect((await row()).cron).toBeNull();
    });

    it('rejects a schedule shorter than 15 minutes', async () => {
      await admin
        .patch(`/api/admin/jobs/${KEY}`)
        .set('X-CSRF-Token', await csrf(admin))
        .send({ everyMinutes: 5 })
        .expect(400);
    });
  });

  describe('scheduled runs', () => {
    it('runs a job once it is due', async () => {
      await setRow({ nextRunAt: new Date(Date.now() - MINUTE_MS) });
      await runner.runDueJobs();
      const [run] = await runs();
      expect(run).toMatchObject({
        trigger: JobRunTriggerEnum.SCHEDULED,
        status: JobRunStatusEnum.SUCCEEDED,
        triggeredByEmail: null,
      });
    });

    it('skips a job that is not due or is turned off', async () => {
      await runner.runDueJobs();
      await setRow({
        nextRunAt: new Date(Date.now() - MINUTE_MS),
        enabled: false,
      });
      await runner.runDueJobs();
      expect(await runs()).toHaveLength(0);
    });

    it('runs a due job once when two processes check at the same time', async () => {
      await setRow({ nextRunAt: new Date(Date.now() - MINUTE_MS) });
      await Promise.all([runner.runDueJobs(), runner.runDueJobs()]);
      expect(await runs()).toHaveLength(1);
    });

    // A run another process started, whose heartbeat last beat at `heartbeatAt`
    const seedClaim = async (heartbeatAt: Date) => {
      const claimedAt = new Date(Date.now() - 3 * STALE_CLAIM_MS);
      await setRow({
        runningSince: claimedAt,
        heartbeatAt,
        nextRunAt: claimedAt,
      });
      await ctx.orm.em.fork().insert(JobRun, {
        jobKey: KEY,
        trigger: JobRunTriggerEnum.SCHEDULED,
        startedAt: claimedAt,
        processId: 'other:1',
      });
    };

    it('frees a job whose process stopped mid-run', async () => {
      await seedClaim(new Date(Date.now() - STALE_CLAIM_MS - MINUTE_MS));

      await runner.runDueJobs();
      const [stale, next] = await runs();
      expect(stale.status).toBe(JobRunStatusEnum.FAILED);
      expect(stale.error).toContain('Stopped before it finished');
      // Still overdue, so it runs again straight away
      expect(next.status).toBe(JobRunStatusEnum.SUCCEEDED);
    });

    it('leaves a long run alone while its heartbeat keeps going', async () => {
      await seedClaim(new Date());

      await runner.runDueJobs();
      const [run, ...others] = await runs();
      expect(run.status).toBe(JobRunStatusEnum.RUNNING);
      expect(others).toHaveLength(0);
    });

    it('frees a stopped run on Run now, even with scheduled jobs off', async () => {
      await seedClaim(new Date(Date.now() - STALE_CLAIM_MS - MINUTE_MS));

      await admin
        .post(`/api/admin/jobs/${KEY}/run`)
        .set('X-CSRF-Token', await csrf(admin))
        .expect(202);
      await runner.whenIdle();
      const [stale, next] = await runs();
      expect(stale.status).toBe(JobRunStatusEnum.FAILED);
      expect(next).toMatchObject({
        trigger: JobRunTriggerEnum.MANUAL,
        status: JobRunStatusEnum.SUCCEEDED,
      });
    });
  });

  it('adds the job rows on first use when startup could not', async () => {
    await ctx.orm.em.fork().nativeDelete(PlatformJob, {});
    // As if the startup sync had failed
    Object.assign(runner, { synced: false });

    const res = await admin.get('/api/admin/jobs').expect(200);
    expect((res.body as PlatformJobDto[]).map((job) => job.key)).toEqual(
      runner.definitions.map((job) => job.key),
    );
    // Put back what beforeEach expects
    await setRow({ nextRunAt: new Date(Date.now() + DAY_MS) });
  });

  it('deletes logs and job runs older than the log retention', async () => {
    const em = ctx.orm.em.fork();
    // Retention defaults to 30 days
    const old = new Date(Date.now() - 40 * DAY_MS);
    await em.insertMany(AppLog, [
      {
        createdAt: old,
        level: LogLevelEnum.ERROR,
        source: LogSourceEnum.WORKER,
        message: 'ancient',
        processId: 'test:1',
      },
      {
        createdAt: new Date(),
        level: LogLevelEnum.ERROR,
        source: LogSourceEnum.WORKER,
        message: 'recent',
        processId: 'test:1',
      },
    ]);
    await em.insertMany(RequestLog, [
      {
        requestId: '00000000-0000-4000-8000-000000000001',
        createdAt: old,
        method: 'GET',
        path: '/api/ancient',
        statusCode: 500,
        durationMs: 1,
      },
    ]);
    await em.insertMany(RequestTiming, [
      {
        createdAt: old,
        method: 'GET',
        statusCode: 200,
        durationMs: 1,
        dbMs: 0,
        queryCount: 0,
      },
    ]);
    await em.insertMany(ServerSample, [
      {
        createdAt: old,
        processId: 'test:1',
        cpuPercent: 1,
        memoryPercent: 1,
        eventLoopDelayMs: 0,
        dbPingMs: 1,
        gradingRunning: 0,
        gradingQueued: 0,
      },
    ]);
    await em.insertMany(JobRun, [
      {
        jobKey: KEY,
        trigger: JobRunTriggerEnum.SCHEDULED,
        status: JobRunStatusEnum.SUCCEEDED,
        startedAt: old,
        processId: 'test:1',
      },
    ]);

    expect(await pruneJob.run(ctx.orm.em.fork())).toEqual({
      appLogs: 1,
      requestLogs: 1,
      requestTimings: 1,
      serverSamples: 1,
      jobRuns: 1,
      agentCalls: 0,
    });
    expect(await em.count(AppLog, { message: 'ancient' })).toBe(0);
    expect(await em.count(AppLog, { message: 'recent' })).toBe(1);
  });

  it('deletes submission files only from courses archived past the retention period', async () => {
    const em = ctx.orm.em.fork();
    const types = await seedLookupTypes(em);
    const teacherUser = await seedUser(em, Role.TEACHER, 'jobs.files.teacher');
    const student = await seedUser(em, Role.STUDENT, 'jobs.files.student');
    const dir = getSubmissionsDir();
    await fs.mkdir(dir, { recursive: true });
    const names: string[] = [];

    // A step with one submission, whose content names a stored file
    const submit = async (
      label: string,
      archivedDaysAgo: number | null,
      status = GradingStatusEnum.GRADED,
      type = SubmissionTypeEnum.FileUpload,
    ) => {
      const course = await seedCourse(em, teacherUser, label);
      course.archivedAt =
        archivedDaysAgo === null
          ? null
          : new Date(Date.now() - archivedDaysAgo * DAY_MS);
      const step = await seedStep(em, await seedAssignment(em, course), {
        gradingType: types.grading[GradingTypeEnum.AUTOGRADE],
        submissionType: types.submission[type],
      });
      const content = `jobs-e2e-${label}.zip`;
      const solution = em.create(Solution, {
        user: student,
        step,
        attempts: 1,
        isComplete: true,
      });
      em.create(Submission, {
        solution,
        content,
        status,
        grade: 9,
        feedback_html: '<p>ok</p>',
      });
      await em.flush();
      await fs.writeFile(path.join(dir, content), 'zip');
      names.push(content);
      return content;
    };
    const stored = async () => {
      const files = await fs.readdir(dir);
      return names.filter((name) => files.includes(name));
    };

    try {
      const old = await submit('old', 40);
      const oldFile = await submit(
        'old-file',
        40,
        GradingStatusEnum.AWAITING_REVIEW,
        SubmissionTypeEnum.File,
      );
      const kept = [
        await submit('recent', 20),
        await submit('active', null),
        await submit('running', 40, GradingStatusEnum.RUNNING),
        // A written answer that happens to match a file's name
        await submit(
          'text',
          40,
          GradingStatusEnum.GRADED,
          SubmissionTypeEnum.PlainText,
        ),
      ];
      vi.stubEnv('ARCHIVED_SUBMISSION_RETENTION_DAYS', '30');
      const job = ctx.app.get(PruneArchivedSubmissionFilesJob);

      // Dry run unless it's turned off
      expect(await job.run(ctx.orm.em.fork())).toEqual({
        filesToDelete: 2,
        megabytes: 0,
      });
      expect(await stored()).toEqual(names);

      vi.stubEnv('ARCHIVED_SUBMISSION_DRY_RUN', 'false');
      expect(await job.run(ctx.orm.em.fork())).toEqual({
        filesDeleted: 2,
        megabytes: 0,
      });
      expect(await stored()).toEqual(kept);
      const rows = await ctx.orm.em
        .fork()
        .find(Submission, { content: { $in: [old, oldFile] } });
      expect(rows.map((submission) => submission.grade)).toEqual([9, 9]);

      // The next run has nothing left to delete
      expect(await job.run(ctx.orm.em.fork())).toMatchObject({
        filesDeleted: 0,
      });
    } finally {
      vi.unstubAllEnvs();
      await Promise.all(
        names.map((name) => fs.rm(path.join(dir, name), { force: true })),
      );
    }
  });

  it('deletes only the sessions that have expired', async () => {
    const em = ctx.orm.em.fork();
    const token = (
      tokenHash: string,
      expiresIn: number,
      isRevoked = false,
    ) => ({
      user: adminUser.id,
      tokenHash,
      expiresAt: new Date(Date.now() + expiresIn),
      isRevoked,
      createdAt: new Date(),
    });
    await em.insertMany(RefreshToken, [
      token('expired', -DAY_MS),
      token('expired-revoked', -DAY_MS, true),
      token('current', DAY_MS),
      // Kept until it expires: seeing it again means it was copied
      token('current-revoked', DAY_MS, true),
    ]);

    const job = ctx.app.get(PruneExpiredSessionsJob);
    expect(await job.run(ctx.orm.em.fork())).toEqual({ sessions: 2 });
    const left = await ctx.orm.em.fork().find(RefreshToken, {
      user: adminUser.id,
    });
    const hashes = left.map((row) => row.tokenHash);
    expect(hashes).toEqual(
      expect.arrayContaining(['current', 'current-revoked']),
    );
    expect(hashes).not.toContain('expired');
    // The admin is still signed in
    await admin.get('/api/admin/jobs').expect(200);
  });
});
