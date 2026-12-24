import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { createTestApp, TestApp } from './helpers/app';
import { Agent, csrf, guest, loginAs } from './helpers/auth';
import { seedUser } from './helpers/factories';
import { User } from '../src/users/entities/user.entity';
import { Role } from '../src/users/enums/role.enum';
import { UserFeedback } from '../src/user-feedback/entities/user-feedback.entity';
import { type UserFeedbackListResponseDto } from '../src/user-feedback/dto/user-feedback.dto';

describe('User feedback (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let studentUser: User;
  let student: Agent;
  let teacher: Agent;
  let admin: Agent;

  const send = async (agent: Agent, body: object, status = 204) =>
    agent
      .post('/api/user-feedback')
      .set('X-CSRF-Token', await csrf(agent))
      .send(body)
      .expect(status);

  const list = async (query = '') =>
    (await admin.get(`/api/admin/user-feedback${query}`).expect(200))
      .body as UserFeedbackListResponseDto;

  const remove = async (agent: Agent, id: number | string, status = 204) =>
    agent
      .delete(`/api/admin/user-feedback/${id}`)
      .set('X-CSRF-Token', await csrf(agent))
      .expect(status);

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    const em = ctx.orm.em.fork();
    studentUser = await seedUser(em, Role.STUDENT, 'feedback.student', {
      firstName: 'Ada',
      lastName: 'Lovelace',
    });
    const teacherUser = await seedUser(em, Role.TEACHER, 'feedback.teacher');
    const adminUser = await seedUser(em, Role.PLATFORM_ADMIN, 'feedback.admin');
    student = await loginAs(app, studentUser.email);
    teacher = await loginAs(app, teacherUser.email);
    admin = await loginAs(app, adminUser.email);
  });

  beforeEach(async () => {
    vi.stubEnv('USER_FEEDBACK_ENABLED', 'true');
    await ctx.orm.em.fork().nativeDelete(UserFeedback, {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('is off unless USER_FEEDBACK_ENABLED is true', async () => {
    for (const value of [undefined, '', 'false']) {
      vi.stubEnv('USER_FEEDBACK_ENABLED', value);
      const res = await student.get('/api/user-feedback/status').expect(200);
      expect(res.body).toEqual({ enabled: false });
      await send(student, { type: 'OTHER', message: 'Hello' }, 404);
      await admin.get('/api/admin/user-feedback').expect(404);
    }
    expect(await ctx.orm.em.fork().count(UserFeedback)).toBe(0);

    vi.stubEnv('USER_FEEDBACK_ENABLED', 'true');
    const res = await student.get('/api/user-feedback/status').expect(200);
    expect(res.body).toEqual({ enabled: true });
  });

  it('shows admins what anyone sent, newest first', async () => {
    await send(student, { type: 'BUG_REPORT', message: '  It broke\nhere  ' });
    await send(teacher, { type: 'FEATURE_REQUEST', message: 'Add this' });

    const { items, counts } = await list();
    expect(items.map((f) => [f.type, f.message])).toEqual([
      ['FEATURE_REQUEST', 'Add this'],
      ['BUG_REPORT', 'It broke\nhere'],
    ]);
    // Only what the page shows, not the whole account
    expect(items[1].user).toEqual({
      id: studentUser.id,
      email: studentUser.email,
      firstName: 'Ada',
      lastName: 'Lovelace',
    });
    expect(counts).toEqual({
      all: 2,
      BUG_REPORT: 1,
      FEATURE_REQUEST: 1,
      SUGGESTION: 0,
      OTHER: 0,
    });
  });

  it('lets platform admins send feedback as well as read it', async () => {
    await send(admin, { type: 'SUGGESTION', message: 'From an admin' });

    const { items } = await list();
    expect(items.map((f) => f.message)).toEqual(['From an admin']);
  });

  it('filters by type and pages', async () => {
    for (const message of ['one', 'two', 'three']) {
      await send(student, { type: 'SUGGESTION', message });
    }
    await send(student, { type: 'OTHER', message: 'something else' });

    const second = await list('?type=SUGGESTION&page=2&pageSize=2');
    expect(second.items.map((f) => f.message)).toEqual(['one']);
    expect(second).toMatchObject({ page: 2, pageSize: 2, totalPages: 2 });
    expect(second.counts.all).toBe(4);
    await admin.get('/api/admin/user-feedback?type=NOPE').expect(400);
  });

  it('refuses a missing or unknown type, and an empty or too long message', async () => {
    await send(student, { message: 'Hello' }, 400);
    await send(student, { type: 'PRAISE', message: 'Hello' }, 400);
    await send(student, { type: 'OTHER', message: '   ' }, 400);
    await send(student, { type: 'OTHER', message: 'a'.repeat(5001) }, 400);
    await send(student, { type: 'OTHER', message: 'a'.repeat(5000) });
  });

  it('needs a sign-in to send and a platform admin to read', async () => {
    await send(await guest(app), { type: 'OTHER', message: 'Hello' }, 401);
    await student.get('/api/admin/user-feedback').expect(403);
    await teacher.get('/api/admin/user-feedback').expect(403);
  });

  it('lets platform admins delete one piece of feedback', async () => {
    await send(student, { type: 'OTHER', message: 'keep' });
    await send(student, { type: 'OTHER', message: 'done' });
    const [done] = (await list()).items;

    await remove(student, done.id, 403);
    await remove(teacher, done.id, 403);
    vi.stubEnv('USER_FEEDBACK_ENABLED', 'false');
    await remove(admin, done.id, 404);
    vi.stubEnv('USER_FEEDBACK_ENABLED', 'true');
    expect((await list()).counts.all).toBe(2);

    await remove(admin, done.id);
    const { items, counts } = await list();
    expect(items.map((f) => f.message)).toEqual(['keep']);
    expect(counts).toMatchObject({ all: 1, OTHER: 1 });

    await remove(admin, done.id, 404);
    await remove(admin, 'nope', 400);
  });

  it('keeps the feedback when the account that sent it is deleted', async () => {
    const leaving = await seedUser(ctx.orm.em.fork(), Role.STUDENT);
    await send(await loginAs(app, leaving.email), {
      type: 'OTHER',
      message: 'Goodbye',
    });
    await admin
      .delete(`/api/users/${leaving.id}`)
      .set('X-CSRF-Token', await csrf(admin))
      .expect(200);

    const { items } = await list();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ message: 'Goodbye', user: null });
  });
});
