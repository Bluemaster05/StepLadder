import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { createTestApp, TestApp } from './helpers/app';
import { Agent, anonymous, csrf, loginAs } from './helpers/auth';
import {
  enroll,
  seedAssignment,
  seedCourse,
  seedLookupTypes,
  seedStep,
  seedUser,
} from './helpers/factories';
import { Role } from '../src/users/enums/role.enum';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { PlatformSettings } from '../src/grader-configs/entities/platform-settings.entity';
import { GraderConfig } from '../src/grader-configs/entities/grader-config.entity';
import { GraderImageQueueService } from '../src/grader-images/graderImageQueue';

// Requests that once got a 500. Each must say what is wrong with the request instead
describe('Bad input (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let staff: Agent;
  let studentId: number;
  let courseId: number;
  let assignmentId: number;
  let stepId: number;
  let labId: number;

  const send = async (
    method: 'post' | 'patch' | 'put',
    path: string,
    body: object | string = {},
  ) =>
    staff[method](`/api${path}`)
      .set('X-CSRF-Token', await csrf(staff))
      .set('Content-Type', 'application/json')
      .send(body);

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    const em = ctx.orm.em.fork();
    const types = await seedLookupTypes(em);
    const teacher = await seedUser(em, [Role.TEACHER, Role.PLATFORM_ADMIN]);
    const student = await seedUser(em, Role.STUDENT);
    const course = await seedCourse(em, teacher);
    await enroll(em, course, student);
    const assignment = await seedAssignment(em, course);
    const step = await seedStep(em, assignment, {
      gradingType: types.grading[GradingTypeEnum.CHECKOFF],
      submissionType: types.submission[SubmissionTypeEnum.PlainText],
    });
    studentId = student.id;
    courseId = course.id;
    assignmentId = assignment.id;
    stepId = step.id;
    staff = await loginAs(app, teacher.email);
    const lab = await send('post', '/labs', { name: 'Lab' });
    labId = (lab.body as { id: number }).id;
  });

  afterAll(async () => {
    await ctx?.close();
  });

  describe('null for a field that needs a value', () => {
    it.each([
      ['/courses/:course', 'title'],
      ['/assignments/:assignment', 'title'],
      ['/assignments/:assignment', 'visableToStudents'],
      ['/assignments/:assignment', 'step_progression_mode'],
      ['/steps/:step', 'points'],
      ['/steps/:step', 'order'],
      ['/steps/:step', 'completion_criterion'],
      ['/steps/:step', 'grade_policy'],
      ['/steps/:step', 'max_upload_mb'],
      ['/labs/:lab', 'name'],
      ['/labs/:lab', 'totalPoints'],
      ['/grader-configs/limits', 'maxUploadMb'],
      ['/grader-configs/limits', 'gradingConcurrency'],
      ['/admin/logs/settings', 'slowRequestMs'],
      ['/admin/jobs/prune-old-logs', 'enabled'],
    ])('PATCH %s %s', async (path, field) => {
      const url = path
        .replace(':course', String(courseId))
        .replace(':assignment', String(assignmentId))
        .replace(':step', String(stepId))
        .replace(':lab', String(labId));
      expect((await send('patch', url, { [field]: null })).status).toBe(400);
    });

    it('PATCH a lab setting', async () => {
      const res = await send('patch', `/labs/${labId}`, {
        settings: { command: null },
      });
      expect(res.status).toBe(400);
    });

    it('still clears fields that may be empty', async () => {
      const course = await send('patch', `/courses/${courseId}`, {
        semester: null,
      });
      expect(course.status).toBe(200);
      const assignment = await send('patch', `/assignments/${assignmentId}`, {
        due_date: null,
        instructions: null,
      });
      expect(assignment.status).toBe(200);
      const step = await send('patch', `/steps/${stepId}`, {
        max_attempts: null,
        grader_config_id: null,
        build_command: null,
      });
      expect(step.status).toBe(200);
    });
  });

  it('refuses text Postgres cannot store', async () => {
    const res = await send('post', '/courses', { title: 'a\u0000b' });
    expect(res.status).toBe(400);
    await staff.get('/api/users/search?search=%00').expect(400);
    await staff.get('/api/grader-queue?search=%00').expect(400);
    await anonymous(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":"\\ud800","password":"x"}')
      .expect(400);
  });

  it('refuses a body nested deep enough to overflow the stack', async () => {
    const deep = `{"title":${'['.repeat(20_000)}${']'.repeat(20_000)}}`;
    expect((await send('post', '/courses', deep)).status).toBe(400);
  });

  it('refuses an object that cannot be made a number', async () => {
    const res = await send('patch', `/steps/${stepId}`, {
      points: { toString: 1 },
    });
    expect(res.status).toBe(400);
  });

  it('counts title characters like the database does', async () => {
    // Two characters each to Postgres; class-validator counts one
    const res = await send('post', '/courses', { title: '❤️'.repeat(40) });
    expect(res.status).toBe(400);
    const fits = await send('post', '/courses', { title: '❤️'.repeat(25) });
    expect(fits.status).toBe(201);
  });

  it.each(['2026-W05-1', '20260101', '9999-12-31T23:59:59-23:59'])(
    'refuses the due date %s',
    async (due_date) => {
      const created = await send('post', '/assignments', {
        title: 'Dated',
        course_id: courseId,
        due_date,
      });
      expect(created.status).toBe(400);
      const updated = await send('patch', `/assignments/${assignmentId}`, {
        due_date,
      });
      expect(updated.status).toBe(400);
    },
  );

  it.each([
    '/grading-runs?from=0000-01-01',
    '/admin/logs/requests?to=-271821-04-20T00:00:00Z',
    '/admin/performance/server?to=0000-01-01',
    // No room for the day before it, which is where the range starts by default
    '/admin/performance/server?to=0001-01-01T00:00:00Z',
    '/users/search?page=1e300',
    '/admin/jobs/prune-old-logs/runs?page=1000000000000000000',
  ])('refuses out of range query values: %s', async (path) => {
    await staff.get(`/api${path}`).expect(400);
  });

  it.each([
    ['99999999999999999999', 400],
    ['1.5', 400],
    ['-1', 200],
  ])('checks the id in a grader queue cursor: %s', async (id, status) => {
    const cursor = Buffer.from(JSON.stringify(['recent', '-1', id]));
    await staff
      .get(`/api/grader-queue?cursor=${cursor.toString('base64url')}`)
      .expect(status);
  });

  it('refuses a grade larger than the column holds', async () => {
    const res = await send(
      'put',
      `/assignments/${assignmentId}/students/${studentId}/grade-override`,
      { grade: 3_000_000_000 },
    );
    expect(res.status).toBe(400);
  });

  it('takes the last of two settings for one notification', async () => {
    const settings = await staff.get('/api/notifications/preferences');
    const { type } = (settings.body as { preferences: { type: string }[] })
      .preferences[0];
    const res = await send('patch', '/notifications/preferences', {
      preferences: [
        { type, emailEnabled: true },
        { type, emailEnabled: false },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.preferences).toContainEqual(
      expect.objectContaining({ type, emailEnabled: false }),
    );
    const nested = await send('patch', '/notifications/preferences', {
      preferences: [[]],
    });
    expect(nested.status).toBe(400);
  });

  it.each([
    ['cut off', 'multipart/form-data; boundary=X', '--X\r\n'],
    ['without a boundary', 'multipart/form-data', 'x'],
    [
      'with a bad header',
      'multipart/form-data; boundary=X',
      '--X\r\nfoo\r\n\r\nabc\r\n--X--\r\n',
    ],
  ])('refuses an upload %s', async (_what, type, body) => {
    const res = await staff
      .post('/api/transfer/import')
      .set('X-CSRF-Token', await csrf(staff))
      .set('Content-Type', type)
      .send(body);
    expect(res.status).toBe(400);
  });

  it('ignores a CSRF cookie that is not text', async () => {
    await anonymous(app)
      .get('/api/auth/csrf-token')
      .set('Cookie', '__csrf=j:{"a":1}')
      .expect(200);
  });

  it('serves the first requests on a new server, which all add the same rows', async () => {
    const em = ctx.orm.em.fork();
    await em.nativeDelete(PlatformSettings, {});
    await em.nativeDelete(GraderConfig, { isSystemDefault: true });
    const statuses = await Promise.all(
      Array.from({ length: 8 }, async (_, i) => {
        const path = i % 2 ? '/grader-configs' : '/grader-configs/limits';
        return (await staff.get(`/api${path}`)).status;
      }),
    );
    expect(statuses).toEqual(Array(8).fill(200));
    await expect(em.count(PlatformSettings, {})).resolves.toBe(1);
    await expect(
      em.count(GraderConfig, { isSystemDefault: true }),
    ).resolves.toBe(1);
  });

  it('says the worker is unavailable while its queue is down', async () => {
    const { queue } = app.get(GraderImageQueueService);
    vi.spyOn(queue, 'add').mockRejectedValue(new Error('Redis is down'));
    try {
      expect((await send('post', '/admin/storage/refresh')).status).toBe(503);
      const prune = await send('post', '/admin/storage/images/prune-dangling');
      expect(prune.status).toBe(503);
    } finally {
      vi.restoreAllMocks();
    }
  });
});
