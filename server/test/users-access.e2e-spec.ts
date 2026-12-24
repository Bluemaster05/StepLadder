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
import { seedCourse, seedUser } from './helpers/factories';
import { User } from '../src/users/entities/user.entity';
import { Role } from '../src/users/enums/role.enum';

describe('Users access rules (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;

  let admin: Agent;
  let teacher: Agent;
  let student: Agent;
  let studentUser: User;
  let adminUser: User;

  const createTeacher = async (agent: Agent, body: object, status: number) =>
    agent
      .post('/api/users/teacher')
      .set('X-CSRF-Token', await csrf(agent))
      .send({ firstName: 'Test', lastName: 'User', ...body })
      .expect(status);

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    const em = ctx.orm.em.fork();

    adminUser = await seedUser(em, Role.PLATFORM_ADMIN);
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

      expect(res.body).toMatchObject({ email, roles: [Role.TEACHER] });
      expect(res.body).not.toHaveProperty('hashedPassword');

      const newTeacher = await loginAs(app, email);
      const profile = await newTeacher.get('/api/auth/profile').expect(200);
      expect(profile.body.roles).toEqual([Role.TEACHER]);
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
      // No password is allowed: they're emailed a link to choose one
      await createTeacher(admin, { email: uniqueEmail('missing') }, 201);
      await createTeacher(admin, { password: TEST_PASSWORD }, 400);
      await createTeacher(
        admin,
        {
          email: uniqueEmail('extra'),
          password: TEST_PASSWORD,
          roles: [Role.PLATFORM_ADMIN],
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

  describe('DELETE /api/users/:id', () => {
    const remove = async (agent: Agent, id: number, status: number) =>
      agent
        .delete(`/api/users/${id}`)
        .set('X-CSRF-Token', await csrf(agent))
        .expect(status);

    it('lets a platform admin delete a user', async () => {
      const em = ctx.orm.em.fork();
      const doomed = await seedUser(em, Role.STUDENT, 'doomed');

      const res = await remove(admin, doomed.id, 200);
      expect(res.body).toMatchObject({ id: doomed.id, email: doomed.email });
      expect(res.body).not.toHaveProperty('hashedPassword');
      await admin.get(`/api/users/${doomed.id}`).expect(404);
    });

    it('is for platform admins only', async () => {
      await remove(teacher, studentUser.id, 403);
      await remove(student, studentUser.id, 403);
      await remove(await guest(app), studentUser.id, 401);
      await admin.get(`/api/users/${studentUser.id}`).expect(200);
    });

    it('will not let an admin delete their own account', async () => {
      await remove(admin, adminUser.id, 409);
    });

    it('returns 404 for a user that does not exist', async () => {
      await remove(admin, 99999, 404);
    });

    it('refuses to delete a teacher who still owns courses', async () => {
      const em = ctx.orm.em.fork();
      const owner = await seedUser(em, Role.TEACHER, 'owner');
      await seedCourse(em, owner);

      await remove(admin, owner.id, 409);
    });
  });

  describe('GET /api/users/:id', () => {
    it('returns 404 for a user that does not exist', async () => {
      await admin.get('/api/users/99999').expect(404);
    });

    it('is for platform admins only', async () => {
      await teacher.get(`/api/users/${studentUser.id}`).expect(403);
      await student.get(`/api/users/${studentUser.id}`).expect(403);
    });

    it('no longer serves the old users-in-course placeholder', async () => {
      // GET /users/course/:courseId was removed; "course" is not a numeric id
      await teacher.get('/api/users/course/1').expect(404);
    });

    it('rejects a non-numeric id', async () => {
      await admin.get('/api/users/abc').expect(400);
    });

    it('never returns password hashes in the user list', async () => {
      const res = await admin.get('/api/users').expect(200);
      expect(res.body.length).toBeGreaterThan(0);
      for (const user of res.body) {
        expect(user).not.toHaveProperty('hashedPassword');
      }
    });

    it('is open to platform admins, who manage accounts', async () => {
      const res = await admin.get('/api/users').expect(200);
      const emails = (res.body as { email: string }[]).map((u) => u.email);
      expect(emails).toContain(studentUser.email);
      await admin.get(`/api/users/${studentUser.id}`).expect(200);
    });

    it('is closed to students, and to teachers, who search for students instead', async () => {
      await teacher.get('/api/users').expect(403);
      await student.get('/api/users').expect(403);
      await student.get(`/api/users/${studentUser.id}`).expect(403);
    });
  });

  describe('GET /api/users/search', () => {
    interface Page {
      items: { email: string; roles: Role[] }[];
      page: number;
      pageSize: number;
      totalPages: number;
      counts: Record<'all' | Role, number>;
    }
    const search = async (agent: Agent, query: object, status = 200) => {
      const res = await agent
        .get('/api/users/search')
        .query(query)
        .expect(status);
      return res.body as Page;
    };

    // A batch of users only this test's search term matches
    let tag: string;
    let tagged: string[];
    beforeAll(async () => {
      const em = ctx.orm.em.fork();
      tag = `pager${Date.now()}`;
      const made = [
        await seedUser(em, Role.STUDENT, `${tag}-s1`),
        await seedUser(em, Role.STUDENT, `${tag}-s2`),
        await seedUser(em, Role.STUDENT, `${tag}-s3`),
        await seedUser(em, Role.TEACHER, `${tag}-t1`),
        await seedUser(em, [Role.TEACHER, Role.PLATFORM_ADMIN], `${tag}-ta`),
      ];
      tagged = made.map((u) => u.email).sort();
    });

    it('pages through matching users without repeats', async () => {
      const first = await search(admin, { search: tag, pageSize: 2 });
      expect(first).toMatchObject({ page: 1, pageSize: 2, totalPages: 3 });
      const seen = first.items.map((u) => u.email);
      for (const page of [2, 3]) {
        const res = await search(admin, { search: tag, pageSize: 2, page });
        expect(res.page).toBe(page);
        seen.push(...res.items.map((u) => u.email));
      }
      expect(seen).toEqual(tagged);
    });

    it('returns an empty page past the end', async () => {
      const res = await search(admin, { search: tag, pageSize: 2, page: 9 });
      expect(res.items).toEqual([]);
      expect(res.totalPages).toBe(3);
    });

    it('counts every match per role, a teacher admin under both', async () => {
      const page = await search(admin, { search: tag, pageSize: 1 });
      expect(page.items).toHaveLength(1);
      expect(page.counts).toEqual({
        all: 5,
        STUDENT: 3,
        TEACHER: 2,
        PLATFORM_ADMIN: 1,
      });
    });

    it('filters by role', async () => {
      const teachers = await search(admin, { search: tag, role: Role.TEACHER });
      expect(teachers.items.map((u) => u.email)).toEqual(
        tagged.filter((e) => e.includes('-t')),
      );
      expect(teachers.totalPages).toBe(1);
      const admins = await search(admin, {
        search: tag,
        role: Role.PLATFORM_ADMIN,
      });
      expect(admins.items).toHaveLength(1);
      expect(admins.items[0].roles).toEqual([
        Role.TEACHER,
        Role.PLATFORM_ADMIN,
      ]);
    });

    it('treats % and _ in the search as plain text', async () => {
      const page = await search(admin, { search: '%_' });
      expect(page.items).toEqual([]);
      expect(page.counts.all).toBe(0);
      expect(page.totalPages).toBe(1);
    });

    it('never returns password hashes', async () => {
      const page = await search(admin, { search: tag });
      for (const user of page.items) {
        expect(user).not.toHaveProperty('hashedPassword');
      }
    });

    it('validates the query', async () => {
      await search(admin, { pageSize: 0 }, 400);
      await search(admin, { pageSize: 101 }, 400);
      await search(admin, { page: 0 }, 400);
      await search(admin, { role: 'ROOT' }, 400);
    });

    it('is for platform admins only', async () => {
      await search(teacher, {}, 403);
      await search(student, {}, 403);
    });
  });

  describe('POST /api/users', () => {
    const createUser = async (agent: Agent, body: object, status: number) =>
      agent
        .post('/api/users')
        .set('X-CSRF-Token', await csrf(agent))
        .send({ firstName: 'Test', lastName: 'User', ...body })
        .expect(status);

    it.each([
      [[Role.STUDENT]],
      [[Role.TEACHER]],
      [[Role.PLATFORM_ADMIN]],
      [[Role.PLATFORM_ADMIN, Role.TEACHER]],
    ])(
      'lets a platform admin create a user with roles %j, who can log in',
      async (roles) => {
        const email = uniqueEmail('created');
        const res = await createUser(
          admin,
          { email, password: TEST_PASSWORD, roles },
          201,
        );
        expect(res.body).toMatchObject({
          email,
          roles: Object.values(Role).filter((r) => roles.includes(r)),
        });
        expect(res.body).not.toHaveProperty('hashedPassword');
        await loginAs(app, email);
      },
    );

    it('refuses other role combinations and bad input', async () => {
      const body = (roles: unknown) => ({
        email: uniqueEmail('bad'),
        password: TEST_PASSWORD,
        roles,
      });
      await createUser(admin, body([Role.STUDENT, Role.PLATFORM_ADMIN]), 400);
      await createUser(admin, body([Role.STUDENT, Role.TEACHER]), 400);
      await createUser(admin, body([]), 400);
      await createUser(admin, body(['ROOT']), 400);
      await createUser(
        admin,
        { email: uniqueEmail('no-roles'), password: TEST_PASSWORD },
        400,
      );
      await createUser(
        admin,
        {
          email: 'not-an-email',
          password: TEST_PASSWORD,
          roles: [Role.TEACHER],
        },
        400,
      );
    });

    it('refuses an email that is already taken', async () => {
      await createUser(
        admin,
        {
          email: studentUser.email,
          password: TEST_PASSWORD,
          roles: [Role.TEACHER],
        },
        409,
      );
    });

    it('is for platform admins only', async () => {
      const body = {
        email: uniqueEmail('blocked'),
        password: TEST_PASSWORD,
        roles: [Role.TEACHER],
      };
      await createUser(teacher, body, 403);
      await createUser(student, body, 403);
      await createUser(await guest(app), body, 401);
    });
  });
});
