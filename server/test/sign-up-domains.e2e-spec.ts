import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { createTestApp, TestApp } from './helpers/app';
import { Agent, anonymous, csrf, loginAs, TEST_PASSWORD } from './helpers/auth';
import { seedCourse, seedUser } from './helpers/factories';
import { captureMail, CapturedMail } from './helpers/mail';
import { Role } from '../src/users/enums/role.enum';

describe('Sign-up domains (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let mail: CapturedMail;
  let admin: Agent;
  let teacher: Agent;
  let courseId: number;

  const add = async (domain: string, agent = admin) =>
    agent
      .post('/api/admin/sign-up/domains')
      .set('X-CSRF-Token', await csrf(agent))
      .send({ domain });
  const settings = async () =>
    (await admin.get('/api/admin/sign-up').expect(200)).body as {
      enforced: boolean;
      mailConfigured: boolean;
      domains: { id: number; domain: string }[];
    };
  const register = (email: string) =>
    anonymous(app).post('/api/auth/register').send({
      email,
      password: TEST_PASSWORD,
      firstName: 'Ada',
      lastName: 'Lovelace',
    });
  const login = (email: string) =>
    anonymous(app)
      .post('/api/auth/login')
      .send({ email, password: TEST_PASSWORD });

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    mail = captureMail(app);
    const em = ctx.orm.em.fork();
    const adminUser = await seedUser(em, Role.PLATFORM_ADMIN);
    const teacherUser = await seedUser(em, Role.TEACHER);
    courseId = (await seedCourse(em, teacherUser)).id;
    admin = await loginAs(app, adminUser.email);
    teacher = await loginAs(app, teacherUser.email);
  });

  afterEach(() => vi.unstubAllEnvs());

  afterAll(async () => {
    mail.restore();
    await ctx.close();
  });

  it('are managed by platform admins only', async () => {
    await teacher.get('/api/admin/sign-up').expect(403);
    expect((await add('example.edu', teacher)).status).toBe(403);

    expect(await settings()).toEqual({
      enforced: false,
      mailConfigured: false,
      domains: [],
    });
    expect((await add(' @School.edu ')).body).toMatchObject({
      domain: 'school.edu',
    });
    expect((await add('school.edu')).status).toBe(409);
    expect((await add('not a domain')).status).toBe(400);
    const { id } = (await add('old.edu')).body as { id: number };
    const remove = async () =>
      admin
        .delete(`/api/admin/sign-up/domains/${id}`)
        .set('X-CSRF-Token', await csrf(admin));
    expect((await remove()).status).toBe(204);
    expect((await remove()).status).toBe(404);
    expect((await settings()).domains.map((d) => d.domain)).toEqual([
      'school.edu',
    ]);
  });

  it('are not needed outside production, and neither is a verified email', async () => {
    await register('dev@anywhere.com').expect(201);
    await login('dev@anywhere.com').expect(201);
  });

  describe('in production', () => {
    beforeEach(() => vi.stubEnv('NODE_ENV', 'production'));

    it('only lets the listed domains sign up, and only in once verified', async () => {
      expect((await settings()).enforced).toBe(true);
      await register('x@gmail.com').expect(400);
      // A subdomain is another domain, and so is one that only ends the same
      await register('x@students.school.edu').expect(400);
      await register('x@notschool.edu').expect(400);

      await register('Ada@School.edu').expect(201);
      const refused = await login('ada@school.edu').expect(403);
      expect(refused.headers['set-cookie'] ?? []).not.toEqual(
        expect.arrayContaining([expect.stringContaining('access_token=')]),
      );
      // A wrong password says nothing about the account
      await anonymous(app)
        .post('/api/auth/login')
        .send({ email: 'ada@school.edu', password: 'wrong' })
        .expect(401);

      await anonymous(app)
        .post('/api/auth/verify-email')
        .send({ token: mail.tokenFrom('verify-email', 'ada@school.edu') })
        .expect(200);
      await login('ada@school.edu').expect(201);
    });

    it("doesn't invite people who couldn't sign up", async () => {
      vi.stubEnv('NODE_ENV', 'test');
      const token = await csrf(teacher);
      vi.stubEnv('NODE_ENV', 'production');
      const res = await teacher
        .post(`/api/courses/${courseId}/invites`)
        .set('X-CSRF-Token', token)
        .send({ emails: ['new@school.edu', 'new@gmail.com'] })
        .expect(201);
      expect(res.body.map((r) => r.status)).toEqual([
        'INVITED',
        'DOMAIN_NOT_ALLOWED',
      ]);
    });
  });
});
