import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { createTestApp, TestApp } from './helpers/app';
import {
  Agent,
  csrf,
  loginAs,
  TEST_PASSWORD,
  uniqueEmail,
} from './helpers/auth';
import {
  enroll,
  seedAssignment,
  seedCourse,
  seedUser,
} from './helpers/factories';
import { User } from '../src/users/entities/user.entity';
import { Course } from '../src/courses/entities/course.entity';
import { Assignment } from '../src/assignments/entities/assignment.entity';
import { Role } from '../src/users/enums/role.enum';

// A teacher who is also a platform admin gets both: their own courses, and the admin pages
describe('Teacher who is also a platform admin (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;

  let teacherAdmin: Agent;
  let admin: Agent;
  let teacher: Agent;
  let teacherAdminUser: User;
  let teacherUser: User;
  let ownCourse: Course;
  let otherCourse: Course;
  let ownAssignment: Assignment;
  let otherAssignment: Assignment;

  const setRoles = async (
    agent: Agent,
    id: number,
    roles: unknown,
    status: number,
  ) =>
    agent
      .patch(`/api/users/${id}/roles`)
      .set('X-CSRF-Token', await csrf(agent))
      .send({ roles })
      .expect(status);

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    const em = ctx.orm.em.fork();

    teacherAdminUser = await seedUser(
      em,
      [Role.TEACHER, Role.PLATFORM_ADMIN],
      'teacher-admin',
    );
    teacherUser = await seedUser(em, Role.TEACHER);
    const adminUser = await seedUser(em, Role.PLATFORM_ADMIN);

    ownCourse = await seedCourse(em, teacherAdminUser, 'Own Course');
    otherCourse = await seedCourse(em, teacherUser, 'Other Course');
    ownAssignment = await seedAssignment(em, ownCourse);
    otherAssignment = await seedAssignment(em, otherCourse);

    teacherAdmin = await loginAs(app, teacherAdminUser.email);
    admin = await loginAs(app, adminUser.email);
    teacher = await loginAs(app, teacherUser.email);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('has both roles on their profile', async () => {
    const res = await teacherAdmin.get('/api/auth/profile').expect(200);
    expect(res.body).toMatchObject({
      roles: [Role.TEACHER, Role.PLATFORM_ADMIN],
    });
  });

  describe('as a teacher', () => {
    it('sees their own courses and only those', async () => {
      const res = await teacherAdmin.get('/api/courses').expect(200);
      const ids = (res.body as { id: number }[]).map((c) => c.id);
      expect(ids).toEqual([ownCourse.id]);
      await teacherAdmin.get(`/api/courses/${ownCourse.id}`).expect(200);
      await teacherAdmin.get(`/api/courses/${otherCourse.id}`).expect(404);
    });

    it("sees their own assignments, not another teacher's", async () => {
      const res = await teacherAdmin.get('/api/assignments').expect(200);
      const ids = (res.body as { id: number }[]).map((a) => a.id);
      expect(ids).toContain(ownAssignment.id);
      expect(ids).not.toContain(otherAssignment.id);
      await teacherAdmin
        .get(`/api/assignments/${ownAssignment.id}`)
        .expect(200);
      await teacherAdmin
        .get(`/api/assignments/${otherAssignment.id}`)
        .expect(404);
    });

    it('can use teacher-only routes', async () => {
      await teacherAdmin
        .get(
          `/api/courses/${ownAssignment.course.id}/student-candidates?search=te`,
        )
        .expect(200);
    });
  });

  describe('as a platform admin', () => {
    it('can open the admin logs', async () => {
      await teacherAdmin.get('/api/admin/logs/requests').expect(200);
    });

    it('can create a teacher', async () => {
      await teacherAdmin
        .post('/api/users/teacher')
        .set('X-CSRF-Token', await csrf(teacherAdmin))
        .send({
          firstName: 'Test',
          lastName: 'User',
          email: uniqueEmail('by-teacher-admin'),
          password: TEST_PASSWORD,
        })
        .expect(201);
    });
  });

  describe('PATCH /api/users/:id/roles', () => {
    it('makes a teacher a platform admin too, effective on their next login', async () => {
      const em = ctx.orm.em.fork();
      const promoted = await seedUser(em, Role.TEACHER, 'promoted');

      const res = await setRoles(
        admin,
        promoted.id,
        [Role.PLATFORM_ADMIN, Role.TEACHER],
        200,
      );
      expect(res.body).toMatchObject({
        roles: [Role.TEACHER, Role.PLATFORM_ADMIN],
      });
      expect(res.body).not.toHaveProperty('hashedPassword');

      const agent = await loginAs(app, promoted.email);
      await agent.get('/api/admin/logs/requests').expect(200);
    });

    it('lets a platform admin create a teacher who is also an admin, who can then use both roles', async () => {
      const email = uniqueEmail('new-teacher-admin');
      const res = await admin
        .post('/api/users/teacher')
        .set('X-CSRF-Token', await csrf(admin))
        .send({
          email,
          password: TEST_PASSWORD,
          platformAdmin: true,
          firstName: 'Test',
          lastName: 'User',
        })
        .expect(201);
      expect(res.body).toMatchObject({
        email,
        roles: [Role.TEACHER, Role.PLATFORM_ADMIN],
      });
      expect(res.body).not.toHaveProperty('hashedPassword');

      const created = await loginAs(app, email);
      const profile = await created.get('/api/auth/profile').expect(200);
      expect(profile.body).toMatchObject({
        roles: [Role.TEACHER, Role.PLATFORM_ADMIN],
      });
      // Teacher: can make a course and then see it
      const course = await created
        .post('/api/courses')
        .set('X-CSRF-Token', await csrf(created))
        .send({
          title: 'Made by a teacher admin',
          sequence_number: 1,
          semester: 'Fall',
          year: 2026,
        })
        .expect(201);
      const { id: courseId } = course.body as { id: number };
      await created.get(`/api/courses/${courseId}`).expect(200);
      // Admin: admin-only routes
      await created.get('/api/admin/logs/requests').expect(200);
    });

    it('creates a plain teacher when platformAdmin is false or left out', async () => {
      for (const platformAdmin of [false, undefined]) {
        const res = await admin
          .post('/api/users/teacher')
          .set('X-CSRF-Token', await csrf(admin))
          .send({
            firstName: 'Test',
            lastName: 'User',
            email: uniqueEmail('plain-teacher'),
            password: TEST_PASSWORD,
            platformAdmin,
          })
          .expect(201);
        expect(res.body).toMatchObject({ roles: [Role.TEACHER] });
      }
    });

    it('does not let a teacher create a teacher admin', async () => {
      await teacher
        .post('/api/users/teacher')
        .set('X-CSRF-Token', await csrf(teacher))
        .send({
          firstName: 'Test',
          lastName: 'User',
          email: uniqueEmail('blocked'),
          password: TEST_PASSWORD,
          platformAdmin: true,
        })
        .expect(403);
    });

    it('refuses every other combination of roles', async () => {
      const em = ctx.orm.em.fork();
      const user = await seedUser(em, Role.STUDENT, 'combo');
      await setRoles(admin, user.id, [Role.STUDENT, Role.PLATFORM_ADMIN], 400);
      await setRoles(admin, user.id, [Role.STUDENT, Role.TEACHER], 400);
      await setRoles(admin, user.id, [], 400);
      await setRoles(admin, user.id, ['ROOT'], 400);
      await setRoles(admin, user.id, Role.TEACHER, 400);
    });

    it('will not let an admin remove their own admin role', async () => {
      await setRoles(teacherAdmin, teacherAdminUser.id, [Role.TEACHER], 409);
    });

    it('is for platform admins only', async () => {
      await setRoles(
        teacher,
        teacherUser.id,
        [Role.TEACHER, Role.PLATFORM_ADMIN],
        403,
      );
    });

    it('returns 404 for an unknown user', async () => {
      await setRoles(admin, 999999, [Role.TEACHER], 404);
    });
  });

  describe('GET /api/users/:id/role-options', () => {
    it('gives the reason a change would be refused, and the PATCH refuses with it', async () => {
      const em = ctx.orm.em.fork();
      const student = await seedUser(em, Role.STUDENT, 'enrolled');
      await enroll(em, otherCourse, student);

      const res = await admin
        .get(`/api/users/${student.id}/role-options`)
        .expect(200);
      const options = res.body as {
        roles: Role[];
        current: boolean;
        conflict: string | null;
      }[];
      expect(options.map((o) => o.roles)).toEqual([
        [Role.STUDENT],
        [Role.TEACHER],
        [Role.PLATFORM_ADMIN],
        [Role.TEACHER, Role.PLATFORM_ADMIN],
        [Role.STUDENT, Role.PLATFORM_VIEWER],
        [Role.TEACHER, Role.PLATFORM_VIEWER],
      ]);
      expect(options[0]).toMatchObject({ current: true, conflict: null });
      const teacherOption = options[1];
      expect(teacherOption.conflict).toMatch(
        /Remove this user from their courses/,
      );

      const refused = await setRoles(admin, student.id, [Role.TEACHER], 409);
      expect((refused.body as { message: string }).message).toBe(
        teacherOption.conflict,
      );
    });

    it("refuses removing the teacher role from a course's teacher", async () => {
      const res = await admin
        .get(`/api/users/${teacherUser.id}/role-options`)
        .expect(200);
      const options = res.body as { roles: Role[]; conflict: string | null }[];
      // [STUDENT], [TEACHER], [PLATFORM_ADMIN], [TEACHER, PLATFORM_ADMIN]
      expect(options[2]).toMatchObject({ roles: [Role.PLATFORM_ADMIN] });
      expect(options[2].conflict).toMatch(
        /Give this teacher's courses to another teacher/,
      );
    });

    it('is for platform admins only', async () => {
      await teacher
        .get(`/api/users/${teacherUser.id}/role-options`)
        .expect(403);
    });

    it('returns 404 for an unknown user', async () => {
      await admin.get('/api/users/999999/role-options').expect(404);
    });
  });
});
