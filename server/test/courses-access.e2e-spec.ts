import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { createTestApp, TestApp } from './helpers/app';
import { Agent, csrf, guest, loginAs } from './helpers/auth';
import {
  enroll,
  seedAssignment,
  seedCourse,
  seedUser,
} from './helpers/factories';
import { User } from '../src/users/entities/user.entity';
import { Course } from '../src/courses/entities/course.entity';
import { Role } from '../src/users/enums/role.enum';
import { Semester } from '../src/courses/enums/semester.enum';
import { CourseMembershipRole } from '../src/courses/enums/course-membership-role.enum';
import { CourseRole } from '../src/courses/enums/course-role.enum';

describe('Courses access rules (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;

  let teacher: Agent;
  let otherTeacher: Agent;
  let ta: Agent;
  let student: Agent;
  let outsider: Agent;

  let studentUser: User;
  let newcomer: User;
  let adminUser: User;
  let courseId: number;
  let studentMembershipId: number;

  const validCourse = {
    title: 'New Course',
    sequence_number: 101,
    semester: Semester.Fall,
    year: 2026,
  };

  const send = async (
    agent: Agent,
    method: 'post' | 'patch' | 'delete',
    url: string,
    body: object,
    status: number,
  ) =>
    agent[method](url)
      .set('X-CSRF-Token', await csrf(agent))
      .send(body)
      .expect(status);

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    const em = ctx.orm.em.fork();

    const teacherUser = await seedUser(em, Role.TEACHER);
    const otherTeacherUser = await seedUser(em, Role.TEACHER, 'other-teacher');
    const taUser = await seedUser(em, Role.STUDENT, 'ta');
    studentUser = await seedUser(em, Role.STUDENT);
    const outsiderUser = await seedUser(em, Role.STUDENT, 'outsider');
    newcomer = await seedUser(em, Role.STUDENT, 'newcomer');
    adminUser = await seedUser(em, Role.PLATFORM_ADMIN);

    const course = await seedCourse(em, teacherUser);
    await enroll(em, course, taUser, CourseMembershipRole.TEACHING_ASSISTANT);
    studentMembershipId = (await enroll(em, course, studentUser)).id;
    courseId = course.id;

    teacher = await loginAs(app, teacherUser.email);
    otherTeacher = await loginAs(app, otherTeacherUser.email);
    ta = await loginAs(app, taUser.email);
    student = await loginAs(app, studentUser.email);
    outsider = await loginAs(app, outsiderUser.email);
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe('POST /api/courses', () => {
    it('validates the body', async () => {
      await send(
        teacher,
        'post',
        '/api/courses',
        { ...validCourse, title: 5 },
        400,
      );
      await send(
        teacher,
        'post',
        '/api/courses',
        { ...validCourse, semester: 'Monsoon' },
        400,
      );
      await send(
        teacher,
        'post',
        '/api/courses',
        { ...validCourse, extra: true },
        400,
      );
    });

    it('creates a course with only a title', async () => {
      const res = await send(
        teacher,
        'post',
        '/api/courses',
        { title: 'Just a title' },
        201,
      );
      expect(res.body.title).toBe('Just a title');
    });

    it('rejects negative numbers', async () => {
      await send(
        teacher,
        'post',
        '/api/courses',
        { ...validCourse, sequence_number: -1 },
        400,
      );
      await send(
        teacher,
        'post',
        '/api/courses',
        { ...validCourse, year: -1 },
        400,
      );
    });

    it('rejects a title longer than the column allows', async () => {
      await send(
        teacher,
        'post',
        '/api/courses',
        { ...validCourse, title: 'x'.repeat(51) },
        400,
      );
    });

    it('is for teachers only', async () => {
      await send(student, 'post', '/api/courses', validCourse, 403);
      await send(ta, 'post', '/api/courses', validCourse, 403);
      await send(await guest(app), 'post', '/api/courses', validCourse, 401);
    });
  });

  describe('GET /api/courses', () => {
    it('tells each member their role in the course', async () => {
      const asStudent = await student.get('/api/courses').expect(200);
      expect(asStudent.body).toEqual([
        expect.objectContaining({ id: courseId, role: CourseRole.STUDENT }),
      ]);

      const asTa = await ta.get('/api/courses').expect(200);
      expect(asTa.body).toEqual([
        expect.objectContaining({
          id: courseId,
          role: CourseRole.TEACHING_ASSISTANT,
        }),
      ]);

      const asOutsider = await outsider.get('/api/courses').expect(200);
      expect(asOutsider.body).toEqual([]);
    });

    it('lets members read the course but not outsiders', async () => {
      await student.get(`/api/courses/${courseId}`).expect(200);
      await outsider.get(`/api/courses/${courseId}`).expect(404);
    });
  });

  describe('POST /api/courses/:id/visit', () => {
    const listIds = async (agent: Agent) =>
      (
        (await agent.get('/api/courses').expect(200)).body as { id: number }[]
      ).map((c) => c.id);

    it('puts the course first, for that user only', async () => {
      const em = ctx.orm.em.fork();
      const owner = await seedUser(em, Role.TEACHER, 'visits-teacher');
      const member = await seedUser(em, Role.STUDENT, 'visits-student');
      const older = await seedCourse(em, owner, 'Older');
      const newer = await seedCourse(em, owner, 'Newer');
      await enroll(em, older, member);
      await enroll(em, newer, member);
      const ownerAgent = await loginAs(app, owner.email);
      const memberAgent = await loginAs(app, member.email);
      expect(await listIds(ownerAgent)).toEqual([newer.id, older.id]);

      const visit = (agent: Agent, id: number) =>
        send(agent, 'post', `/api/courses/${id}/visit`, {}, 204);
      await visit(ownerAgent, older.id);
      expect(await listIds(ownerAgent)).toEqual([older.id, newer.id]);
      expect(await listIds(memberAgent)).toEqual([newer.id, older.id]);

      await visit(memberAgent, older.id);
      expect(await listIds(memberAgent)).toEqual([older.id, newer.id]);

      // Opening one again updates its visit
      await visit(ownerAgent, newer.id);
      await visit(ownerAgent, older.id);
      await visit(ownerAgent, newer.id);
      expect(await listIds(ownerAgent)).toEqual([newer.id, older.id]);
    });

    it("is closed for a course that isn't theirs", async () => {
      const url = `/api/courses/${courseId}/visit`;
      await send(outsider, 'post', url, {}, 404);
      await send(otherTeacher, 'post', url, {}, 404);
    });
  });

  describe('GET /api/courses/:id/member', () => {
    it('lists members for the teacher and TAs', async () => {
      const res = await ta.get(`/api/courses/${courseId}/member`).expect(200);
      expect(res.body.map((m) => m.user.id ?? m.user)).toContain(
        studentUser.id,
      );
      await teacher.get(`/api/courses/${courseId}/member`).expect(200);
    });

    it('is closed to students, outsiders and other teachers', async () => {
      await student.get(`/api/courses/${courseId}/member`).expect(403);
      await outsider.get(`/api/courses/${courseId}/member`).expect(403);
      await otherTeacher.get(`/api/courses/${courseId}/member`).expect(403);
    });
  });

  describe('POST /api/courses/:id/member', () => {
    const url = () => `/api/courses/${courseId}/member`;

    it('validates the body', async () => {
      await send(teacher, 'post', url(), { userId: newcomer.id }, 400);
      await send(
        teacher,
        'post',
        url(),
        { userId: newcomer.id, role: 'OWNER' },
        400,
      );
      await send(
        teacher,
        'post',
        url(),
        { userId: 'abc', role: 'STUDENT' },
        400,
      );
    });

    it('returns 404 for a user that does not exist', async () => {
      await send(
        teacher,
        'post',
        url(),
        { userId: 99999, role: CourseMembershipRole.STUDENT },
        404,
      );
    });

    it('will not enroll a platform admin', async () => {
      await send(
        teacher,
        'post',
        url(),
        { userId: adminUser.id, role: CourseMembershipRole.STUDENT },
        409,
      );
    });

    it('is for the teacher only', async () => {
      const body = { userId: newcomer.id, role: CourseMembershipRole.STUDENT };
      await send(ta, 'post', url(), body, 403);
      await send(student, 'post', url(), body, 403);
    });

    it('enrolls a new member', async () => {
      const res = await send(
        teacher,
        'post',
        url(),
        { userId: newcomer.id, role: CourseMembershipRole.TEACHING_ASSISTANT },
        201,
      );
      expect(res.body.role).toBe(CourseMembershipRole.TEACHING_ASSISTANT);
    });
  });

  describe('membership by id', () => {
    it('is hidden from other teachers', async () => {
      await otherTeacher
        .get(`/api/courses/member/${studentMembershipId}`)
        .expect(404);
      await send(
        otherTeacher,
        'patch',
        `/api/courses/member/${studentMembershipId}`,
        { role: CourseMembershipRole.TEACHING_ASSISTANT },
        404,
      );
    });

    it('cannot be changed by students or TAs', async () => {
      const body = { role: CourseMembershipRole.TEACHING_ASSISTANT };
      await send(
        student,
        'patch',
        `/api/courses/member/${studentMembershipId}`,
        body,
        403,
      );
      await send(
        ta,
        'patch',
        `/api/courses/member/${studentMembershipId}`,
        body,
        403,
      );
    });

    it('validates the new role', async () => {
      await send(
        teacher,
        'patch',
        `/api/courses/member/${studentMembershipId}`,
        { role: 'OWNER' },
        400,
      );
    });

    it('returns 404 for an unknown membership', async () => {
      await send(
        teacher,
        'patch',
        '/api/courses/member/99999',
        { role: CourseMembershipRole.STUDENT },
        404,
      );
    });
  });

  describe('DELETE /api/courses/:id', () => {
    it('refuses to delete a course that still has assignments', async () => {
      const em = ctx.orm.em.fork();
      const created = await send(
        teacher,
        'post',
        '/api/courses',
        validCourse,
        201,
      );
      const course = await em.findOneOrFail(Course, created.body.id);
      await seedAssignment(em, course);

      await send(teacher, 'delete', `/api/courses/${created.body.id}`, {}, 409);
    });

    it('deletes a course that has been opened', async () => {
      const { body } = await send(
        teacher,
        'post',
        '/api/courses',
        validCourse,
        201,
      );
      const url = `/api/courses/${(body as { id: number }).id}`;
      await send(teacher, 'post', `${url}/visit`, {}, 204);
      await send(teacher, 'delete', url, {}, 200);
    });

    it('is for the owning teacher only', async () => {
      await send(student, 'delete', `/api/courses/${courseId}`, {}, 403);
      await send(ta, 'delete', `/api/courses/${courseId}`, {}, 403);
    });
  });
});
