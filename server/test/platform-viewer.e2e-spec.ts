import { createTestApp, type TestApp } from './helpers/app';
import { type Agent, csrf, loginAs } from './helpers/auth';
import { enroll, seedCourse, seedUser } from './helpers/factories';
import { GraderConfig } from '../src/grader-configs/entities/grader-config.entity';
import { GraderConfigResponseDto } from '../src/grader-configs/dto/grader-config.dto';
import { Course } from '../src/courses/entities/course.entity';
import { User } from '../src/users/entities/user.entity';
import { Role } from '../src/users/enums/role.enum';

type Method = 'post' | 'patch' | 'put' | 'delete';

// A platform viewer is a student or teacher who can also read the platform monitoring pages
describe('Platform viewer (e2e)', () => {
  let t: TestApp;
  let admin: Agent;
  let studentViewer: Agent;
  let teacherViewer: Agent;
  let student: Agent;
  let studentViewerUser: User;
  let teacherViewerUser: User;
  let studentUser: User;
  let otherTeacher: User;
  let ownCourse: Course;
  let otherCourse: Course;
  let defaultConfigId: number;
  let otherConfigId: number;
  const feedbackBefore = process.env.USER_FEEDBACK_ENABLED;

  const send = async (
    agent: Agent,
    method: Method,
    url: string,
    body: object = {},
  ) =>
    agent[method](url)
      .set('X-CSRF-Token', await csrf(agent))
      .send(body);

  beforeAll(async () => {
    process.env.USER_FEEDBACK_ENABLED = 'true';
    t = await createTestApp();
    const em = t.orm.em.fork();
    const adminUser = await seedUser(em, Role.PLATFORM_ADMIN);
    studentUser = await seedUser(em, Role.STUDENT);
    studentViewerUser = await seedUser(em, [
      Role.STUDENT,
      Role.PLATFORM_VIEWER,
    ]);
    teacherViewerUser = await seedUser(em, [
      Role.TEACHER,
      Role.PLATFORM_VIEWER,
    ]);
    otherTeacher = await seedUser(em, Role.TEACHER);
    ownCourse = await seedCourse(em, teacherViewerUser, 'Own Course');
    otherCourse = await seedCourse(em, otherTeacher, 'Other Course');
    await enroll(em, otherCourse, studentViewerUser);

    admin = await loginAs(t.app, adminUser.email);
    student = await loginAs(t.app, studentUser.email);
    studentViewer = await loginAs(t.app, studentViewerUser.email);
    teacherViewer = await loginAs(t.app, teacherViewerUser.email);

    const list = await admin.get('/api/grader-configs').expect(200);
    defaultConfigId = (list.body as GraderConfigResponseDto[])[0].id;
    const teacher = await loginAs(t.app, otherTeacher.email);
    const copy = await send(
      teacher,
      'post',
      `/api/grader-configs/${defaultConfigId}/duplicate`,
    );
    expect(copy.status).toBe(201);
    otherConfigId = (copy.body as GraderConfigResponseDto).id;
  });

  afterAll(async () => {
    if (feedbackBefore === undefined) delete process.env.USER_FEEDBACK_ENABLED;
    else process.env.USER_FEEDBACK_ENABLED = feedbackBefore;
    await t.close();
  });

  const viewers = (): [string, Agent][] => [
    ['student viewer', studentViewer],
    ['teacher viewer', teacherViewer],
  ];

  it('reads every monitoring page; a plain student reads none', async () => {
    const urls = [
      '/api/admin/jobs',
      '/api/admin/jobs/prune-old-logs',
      '/api/admin/jobs/prune-old-logs/runs',
      '/api/admin/logs/requests',
      '/api/admin/logs/app',
      '/api/admin/logs/settings',
      '/api/admin/performance/requests',
      '/api/admin/performance/endpoints',
      '/api/admin/performance/server',
      '/api/admin/storage',
      `/api/admin/storage/users/${otherTeacher.id}`,
      '/api/admin/user-feedback',
      '/api/grader-configs',
      '/api/grader-configs/limits',
      `/api/grader-configs/${otherConfigId}`,
      `/api/grader-configs/${otherConfigId}/usage`,
      `/api/grader-configs/${otherConfigId}/builds`,
    ];
    for (const url of urls) {
      for (const [who, agent] of viewers()) {
        const res = await agent.get(url);
        expect([who, url, res.status]).toEqual([who, url, 200]);
      }
      const refused = await student.get(url);
      expect([url, refused.status]).toEqual([url, 403]);
    }
  });

  it('sees the server behind the platform limits', async () => {
    const res = await studentViewer
      .get('/api/grader-configs/limits')
      .expect(200);
    expect(res.body).toHaveProperty('hostResources');
  });

  it('cannot change anything on those pages', async () => {
    const calls: [Method, string, object?][] = [
      ['post', '/api/admin/jobs/prune-old-logs/run'],
      ['patch', '/api/admin/jobs/prune-old-logs', { enabled: false }],
      ['patch', '/api/admin/logs/settings', { logRetentionDays: 5 }],
      ['put', '/api/admin/performance/limits'],
      ['post', '/api/admin/storage/refresh'],
      ['post', '/api/admin/storage/images/remove', { imageId: 'x' }],
      ['post', '/api/admin/storage/images/prune-dangling'],
      ['delete', '/api/admin/user-feedback/1'],
      ['patch', '/api/grader-configs/limits', { maxUploadMb: 1 }],
      ['patch', `/api/grader-configs/${defaultConfigId}`, { name: 'Mine' }],
      ['post', `/api/grader-configs/${defaultConfigId}/rebuild`],
      ['patch', `/api/grader-configs/${otherConfigId}`, { name: 'Mine' }],
      ['delete', `/api/grader-configs/${otherConfigId}`],
    ];
    for (const [method, url, body] of calls) {
      for (const [who, agent] of viewers()) {
        const res = await send(agent, method, url, body);
        expect([who, method, url, res.status]).toEqual([who, method, url, 403]);
      }
    }
  });

  it('leaves making configs to teachers', async () => {
    const url = `/api/grader-configs/${defaultConfigId}/duplicate`;
    expect((await send(studentViewer, 'post', url)).status).toBe(403);
    expect(
      await t.orm.em.fork().count(GraderConfig, {
        owner: studentViewerUser.id,
      }),
    ).toBe(0);
    expect((await send(teacherViewer, 'post', url)).status).toBe(201);
  });

  it('has no access to the other admin pages', async () => {
    for (const [, agent] of viewers()) {
      await agent.get('/api/users/search').expect(403);
      await agent.get(`/api/users/${studentUser.id}`).expect(403);
      await agent.get('/api/admin/email/settings').expect(403);
      await agent.get('/api/admin/sign-up').expect(403);
    }
    await studentViewer.get('/api/storage/me').expect(403);
  });

  it('keeps the courses of the role it was added to', async () => {
    const ids = async (agent: Agent) =>
      ((await agent.get('/api/courses').expect(200)).body as Course[]).map(
        (c) => c.id,
      );
    expect(await ids(studentViewer)).toEqual([otherCourse.id]);
    expect(await ids(teacherViewer)).toEqual([ownCourse.id]);
    await teacherViewer.get(`/api/courses/${otherCourse.id}`).expect(404);
  });

  it('is given to students and teachers by an admin, never to an admin', async () => {
    const url = `/api/users/${studentUser.id}/roles`;
    const set = (roles: Role[]) => send(admin, 'patch', url, { roles });

    const given = await set([Role.PLATFORM_VIEWER, Role.STUDENT]);
    expect(given.status).toBe(200);
    expect(given.body).toMatchObject({
      roles: [Role.STUDENT, Role.PLATFORM_VIEWER],
    });
    // Roles are read on each request, so it applies without signing in again
    await student.get('/api/admin/jobs').expect(200);

    expect((await set([Role.PLATFORM_VIEWER])).status).toBe(400);
    expect(
      (await set([Role.PLATFORM_VIEWER, Role.PLATFORM_ADMIN])).status,
    ).toBe(400);

    expect((await set([Role.STUDENT])).status).toBe(200);
    await student.get('/api/admin/jobs').expect(403);
  });

  it('cannot change roles, including its own', async () => {
    const res = await send(
      teacherViewer,
      'patch',
      `/api/users/${teacherViewerUser.id}/roles`,
      { roles: [Role.TEACHER, Role.PLATFORM_ADMIN] },
    );
    expect(res.status).toBe(403);
  });
});
