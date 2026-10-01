import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { createTestApp, TestApp } from './helpers/app';
import {
  Agent,
  csrf,
  guest,
  loginAs,
  TEST_PASSWORD,
  uniqueEmail,
} from './helpers/auth';
import { seedUser } from './helpers/factories';
import { User } from '../src/users/entities/user.entity';
import { Role } from '../src/users/enums/role.enum';

describe('Users access rules (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;

  let admin: Agent;
  let teacher: Agent;
  let student: Agent;
  let studentUser: User;

  const createTeacher = async (agent: Agent, body: object, status: number) =>
    agent
      .post('/api/users/teacher')
      .set('X-CSRF-Token', await csrf(agent))
      .send(body)
      .expect(status);

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    const em = ctx.orm.em.fork();

    const adminUser = await seedUser(em, Role.PLATFORM_ADMIN);
    const teacherUser = await seedUser(em, Role.TEACHER);
    studentUser = await seedUser(em, Role.STUDENT);

    admin = await loginAs(app, adminUser.email);
    teacher = await loginAs(app, teacherUser.email);
    student = await loginAs(app, studentUser.email);
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe('POST /api/users/teacher', () => {
    it('creates a teacher who can then log in, without exposing the password hash', async () => {
      const email = uniqueEmail('new-teacher');
      const res = await createTeacher(
        admin,
        { email, password: TEST_PASSWORD },
        201,
      );

      expect(res.body).toMatchObject({ email, role: Role.TEACHER });
      expect(res.body).not.toHaveProperty('hashedPassword');

      const newTeacher = await loginAs(app, email);
      const profile = await newTeacher.get('/api/auth/profile').expect(200);
      expect(profile.body.role).toBe(Role.TEACHER);
    });

    it('refuses an email that is already taken', async () => {
      await createTeacher(
        admin,
        { email: studentUser.email, password: TEST_PASSWORD },
        409,
      );
    });

    it('validates the body', async () => {
      await createTeacher(
        admin,
        { email: 'not-an-email', password: TEST_PASSWORD },
        400,
      );
      await createTeacher(
        admin,
        { email: uniqueEmail('short'), password: '123' },
        400,
      );
      await createTeacher(admin, { email: uniqueEmail('missing') }, 400);
      await createTeacher(
        admin,
        {
          email: uniqueEmail('extra'),
          password: TEST_PASSWORD,
          role: Role.PLATFORM_ADMIN,
        },
        400,
      );
    });

    it('is for platform admins only', async () => {
      const body = { email: uniqueEmail('blocked'), password: TEST_PASSWORD };
      await createTeacher(teacher, body, 403);
      await createTeacher(student, body, 403);
      await createTeacher(await guest(app), body, 401);
    });
  });

  describe('GET and DELETE /api/users/:id', () => {
    it('returns 404 for a user that does not exist', async () => {
      await teacher.get('/api/users/99999').expect(404);
      await teacher
        .delete('/api/users/99999')
        .set('X-CSRF-Token', await csrf(teacher))
        .expect(404);
    });

    it('rejects a non-numeric id', async () => {
      await teacher.get('/api/users/abc').expect(400);
    });

    it('never returns password hashes in the user list', async () => {
      const res = await teacher.get('/api/users').expect(200);
      expect(res.body.length).toBeGreaterThan(0);
      for (const user of res.body) {
        expect(user).not.toHaveProperty('hashedPassword');
      }
    });

    it('is closed to students and platform admins', async () => {
      await student.get('/api/users').expect(403);
      await student.get(`/api/users/${studentUser.id}`).expect(403);
      await admin.get('/api/users').expect(403);
    });
  });
});
