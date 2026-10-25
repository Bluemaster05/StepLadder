import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { createTestApp, TestApp } from './helpers/app';
import {
  Agent,
  csrf,
  loginAs,
  TEST_PASSWORD,
  uniqueEmail,
} from './helpers/auth';
import { seedUser } from './helpers/factories';
import { User } from '../src/users/entities/user.entity';
import { Role } from '../src/users/enums/role.enum';
import { LogWriter } from '../src/logging/logWriter.service';
import { RequestLog } from '../src/logging/entities/request-log.entity';
import { RequestLogModeEnum } from '../src/logging/enums/requestLogMode.enum';

describe('Admin changes to a user’s email and password (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;

  let admin: Agent;
  let teacher: Agent;
  let adminUser: User;

  const changeEmail = async (
    agent: Agent,
    id: number,
    body: object,
    status: number,
  ) =>
    agent
      .patch(`/api/users/${id}/email`)
      .set('X-CSRF-Token', await csrf(agent))
      .send(body)
      .expect(status);

  const changePassword = async (
    agent: Agent,
    id: number,
    body: object,
    status: number,
  ) =>
    agent
      .patch(`/api/users/${id}/password`)
      .set('X-CSRF-Token', await csrf(agent))
      .send(body)
      .expect(status);

  const login = (email: string, password: string) =>
    request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password });

  // A refresh needs the CSRF header like any other write
  const refresh = async (agent: Agent, status: number) =>
    agent
      .post('/api/auth/refresh')
      .set('X-CSRF-Token', await csrf(agent))
      .expect(status);

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    const em = ctx.orm.em.fork();

    adminUser = await seedUser(em, Role.PLATFORM_ADMIN, 'creds.admin');
    const teacherUser = await seedUser(em, Role.TEACHER, 'creds.teacher');

    admin = await loginAs(app, adminUser.email);
    teacher = await loginAs(app, teacherUser.email);
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe('PATCH /api/users/:id/email', () => {
    it('changes the email the user logs in with', async () => {
      const student = await seedUser(ctx.orm.em.fork(), Role.STUDENT);
      const email = uniqueEmail('renamed');

      const res = await changeEmail(admin, student.id, { email }, 200);
      expect(res.body).toMatchObject({ id: student.id, email });
      expect(res.body).not.toHaveProperty('hashedPassword');

      await login(email, TEST_PASSWORD).expect(201);
      await login(student.email, TEST_PASSWORD).expect(401);
    });

    it('refuses an email another user has', async () => {
      const em = ctx.orm.em.fork();
      const student = await seedUser(em, Role.STUDENT);
      const other = await seedUser(em, Role.STUDENT);

      await changeEmail(admin, student.id, { email: other.email }, 409);
    });

    it('accepts the user’s own current email unchanged', async () => {
      const student = await seedUser(ctx.orm.em.fork(), Role.STUDENT);
      await changeEmail(admin, student.id, { email: student.email }, 200);
    });

    it('shows an admin their own new email straight away, before the token is reissued', async () => {
      const self = await seedUser(
        ctx.orm.em.fork(),
        Role.PLATFORM_ADMIN,
        'creds.self-email',
      );
      const here = await loginAs(app, self.email);
      const email = uniqueEmail('creds.self-renamed');

      await changeEmail(here, self.id, { email }, 200);

      const profile = await here.get('/api/auth/profile').expect(200);
      expect(profile.body).toMatchObject({ id: self.id, email });
    });

    it('rejects an invalid email', async () => {
      const student = await seedUser(ctx.orm.em.fork(), Role.STUDENT);
      await changeEmail(admin, student.id, { email: 'not-an-email' }, 400);
    });

    it('returns 404 for an unknown user', async () => {
      await changeEmail(admin, 999999, { email: uniqueEmail('x') }, 404);
    });

    it('is for platform admins only', async () => {
      const student = await seedUser(ctx.orm.em.fork(), Role.STUDENT);
      await changeEmail(teacher, student.id, { email: uniqueEmail('x') }, 403);
    });
  });

  describe('PATCH /api/users/:id/password', () => {
    it('replaces the password and signs the user out of their sessions', async () => {
      const student = await seedUser(ctx.orm.em.fork(), Role.STUDENT);
      const studentAgent = await loginAs(app, student.email);

      await changePassword(admin, student.id, { password: 'brandNew1' }, 200);

      await login(student.email, TEST_PASSWORD).expect(401);
      await login(student.email, 'brandNew1').expect(201);
      await refresh(studentAgent, 401);
    });

    it('keeps the session an admin changes their own password from, and signs out their others', async () => {
      const em = ctx.orm.em.fork();
      const self = await seedUser(em, Role.PLATFORM_ADMIN, 'creds.self');
      const here = await loginAs(app, self.email);
      const elsewhere = await loginAs(app, self.email);

      await changePassword(here, self.id, { password: 'brandNew1' }, 200);

      await refresh(here, 201);
      await refresh(elsewhere, 401);
      // The signed-out device trying again must not take the kept session down with it
      await refresh(here, 201);
    });

    it('rejects a password shorter than 6 characters', async () => {
      const student = await seedUser(ctx.orm.em.fork(), Role.STUDENT);
      await changePassword(admin, student.id, { password: 'short' }, 400);
    });

    it('rejects a password longer than 128 characters', async () => {
      const student = await seedUser(ctx.orm.em.fork(), Role.STUDENT);
      await changePassword(
        admin,
        student.id,
        { password: 'x'.repeat(129) },
        400,
      );
    });

    it('returns 404 for an unknown user', async () => {
      await changePassword(admin, 999999, { password: 'brandNew1' }, 404);
    });

    it('is for platform admins only', async () => {
      const student = await seedUser(ctx.orm.em.fork(), Role.STUDENT);
      await changePassword(teacher, student.id, { password: 'brandNew1' }, 403);
    });

    it('never writes the new password to the request log', async () => {
      await admin
        .patch('/api/admin/logs/settings')
        .set('X-CSRF-Token', await csrf(admin))
        .send({ requestLogMode: RequestLogModeEnum.ALL })
        .expect(200);
      const student = await seedUser(ctx.orm.em.fork(), Role.STUDENT);

      const res = await changePassword(
        admin,
        student.id,
        { password: 'loggedNever1' },
        200,
      );

      await app.get(LogWriter).flush();
      const row = await ctx.orm.em
        .fork()
        .findOneOrFail(RequestLog, { requestId: res.headers['x-request-id'] });
      expect(row.requestBody).toEqual(expect.any(String));
      expect(row.requestBody).not.toContain('loggedNever1');
    });
  });
});
