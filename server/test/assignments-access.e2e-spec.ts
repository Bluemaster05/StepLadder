import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { createTestApp, TestApp } from './helpers/app';
import { Agent, anonymous, csrf, guest, loginAs } from './helpers/auth';
import {
  enroll,
  seedAssignment,
  seedCourse,
  seedUser,
} from './helpers/factories';
import { Role } from '../src/users/enums/role.enum';
import { CourseMembershipRole } from '../src/courses/enums/course-membership-role.enum';
import { StepProgressionModeEnum } from '../src/steps/enums/stepProgressionMode.enum';

describe('Assignments access rules (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;

  let teacher: Agent;
  let otherTeacher: Agent;
  let ta: Agent;
  let student: Agent;
  let outsider: Agent;
  let admin: Agent;

  let courseId: number;
  let otherCourseId: number;
  let publishedId: number;
  let draftId: number;
  let otherCourseAssignmentId: number;

  const create = async (agent: Agent, body: object, status: number) =>
    agent
      .post('/api/assignments')
      .set('X-CSRF-Token', await csrf(agent))
      .send(body)
      .expect(status);

  const update = async (
    agent: Agent,
    id: number,
    body: object,
    status: number,
  ) =>
    agent
      .patch(`/api/assignments/${id}`)
      .set('X-CSRF-Token', await csrf(agent))
      .send(body)
      .expect(status);

  const remove = async (agent: Agent, id: number, status: number) =>
    agent
      .delete(`/api/assignments/${id}`)
      .set('X-CSRF-Token', await csrf(agent))
      .expect(status);

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    const em = ctx.orm.em.fork();

    const teacherUser = await seedUser(em, Role.TEACHER);
    const otherTeacherUser = await seedUser(em, Role.TEACHER, 'other-teacher');
    const taUser = await seedUser(em, Role.STUDENT, 'ta');
    const studentUser = await seedUser(em, Role.STUDENT);
    const outsiderUser = await seedUser(em, Role.STUDENT, 'outsider');
    const adminUser = await seedUser(em, Role.PLATFORM_ADMIN);

    const course = await seedCourse(em, teacherUser);
    const otherCourse = await seedCourse(em, otherTeacherUser, 'Other');
    await enroll(em, course, taUser, CourseMembershipRole.TEACHING_ASSISTANT);
    await enroll(em, course, studentUser);

    courseId = course.id;
    otherCourseId = otherCourse.id;
    publishedId = (await seedAssignment(em, course, { title: 'Published' })).id;
    draftId = (
      await seedAssignment(em, course, {
        title: 'Draft',
        visableToStudents: false,
      })
    ).id;
    otherCourseAssignmentId = (await seedAssignment(em, otherCourse)).id;

    teacher = await loginAs(app, teacherUser.email);
    otherTeacher = await loginAs(app, otherTeacherUser.email);
    ta = await loginAs(app, taUser.email);
    student = await loginAs(app, studentUser.email);
    outsider = await loginAs(app, outsiderUser.email);
    admin = await loginAs(app, adminUser.email);
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe('POST /api/assignments', () => {
    it('creates with defaults when only the required fields are given', async () => {
      const res = await create(
        teacher,
        { title: 'Minimal', course_id: courseId },
        201,
      );
      expect(res.body).toMatchObject({
        title: 'Minimal',
        visableToStudents: false,
        stepProgressionMode: StepProgressionModeEnum.FREE,
      });
    });

    it('creates a sequential assignment', async () => {
      const res = await create(
        teacher,
        {
          title: 'Ordered',
          course_id: courseId,
          step_progression_mode: StepProgressionModeEnum.SEQUENTIAL,
        },
        201,
      );
      expect(res.body.stepProgressionMode).toBe(
        StepProgressionModeEnum.SEQUENTIAL,
      );
    });

    it('validates the body', async () => {
      await create(teacher, { course_id: courseId }, 400);
      await create(teacher, { title: 'No course' }, 400);
      await create(
        teacher,
        {
          title: 'Bad mode',
          course_id: courseId,
          step_progression_mode: 'RANDOM',
        },
        400,
      );
      await create(
        teacher,
        { title: 'Extra', course_id: courseId, unexpected: true },
        400,
      );
    });

    it('rejects a title longer than the column allows', async () => {
      await create(
        teacher,
        { title: 'x'.repeat(51), course_id: courseId },
        400,
      );
      await update(teacher, publishedId, { title: 'x'.repeat(51) }, 400);
      // Exactly at the limit is fine
      await create(
        teacher,
        { title: 'x'.repeat(50), course_id: courseId },
        201,
      );
    });

    it("will not create in another teacher's course", async () => {
      await create(teacher, { title: 'Sneaky', course_id: otherCourseId }, 404);
    });

    it('is for teachers only', async () => {
      await create(ta, { title: 'TA', course_id: courseId }, 403);
      await create(student, { title: 'Student', course_id: courseId }, 403);
      await create(admin, { title: 'Admin', course_id: courseId }, 403);
      await create(
        await guest(app),
        { title: 'Guest', course_id: courseId },
        401,
      );
    });
  });

  describe('GET /api/assignments and /api/assignments/:id', () => {
    const ids = (body: { id: number }[]) => body.map((a) => a.id);

    it('shows students only published assignments in their courses', async () => {
      const res = await student
        .get(`/api/assignments?courseId=${courseId}`)
        .expect(200);
      expect(ids(res.body)).toContain(publishedId);
      expect(ids(res.body)).not.toContain(draftId);

      await student.get(`/api/assignments/${publishedId}`).expect(200);
      await student.get(`/api/assignments/${draftId}`).expect(404);
    });

    it('shows TAs drafts too', async () => {
      const res = await ta.get('/api/assignments').expect(200);
      expect(ids(res.body)).toEqual(
        expect.arrayContaining([publishedId, draftId]),
      );
      await ta.get(`/api/assignments/${draftId}`).expect(200);
    });

    it("keeps everyone out of courses they don't belong to", async () => {
      const res = await outsider.get('/api/assignments').expect(200);
      expect(res.body).toEqual([]);
      await outsider.get(`/api/assignments/${publishedId}`).expect(404);

      const teacherList = await teacher.get('/api/assignments').expect(200);
      expect(ids(teacherList.body)).not.toContain(otherCourseAssignmentId);
      await teacher
        .get(`/api/assignments/${otherCourseAssignmentId}`)
        .expect(404);
    });

    it('shows platform admins nothing', async () => {
      const res = await admin.get('/api/assignments').expect(200);
      expect(res.body).toEqual([]);
      await admin.get(`/api/assignments/${publishedId}`).expect(404);
    });

    it('requires authentication', async () => {
      await anonymous(app).get('/api/assignments').expect(401);
      await anonymous(app).get(`/api/assignments/${publishedId}`).expect(401);
    });

    it('rejects a non-numeric id', async () => {
      await teacher.get('/api/assignments/abc').expect(400);
    });
  });

  describe('PATCH and DELETE /api/assignments/:id', () => {
    it("lets only the course's teacher edit, not its TAs", async () => {
      await update(ta, draftId, { visableToStudents: true }, 403);
      const res = await update(
        teacher,
        draftId,
        { visableToStudents: true },
        200,
      );
      expect(res.body.visableToStudents).toBe(true);
      await update(teacher, draftId, { visableToStudents: false }, 200);
    });

    it('switches the progression mode', async () => {
      const res = await update(
        teacher,
        publishedId,
        { step_progression_mode: StepProgressionModeEnum.SEQUENTIAL },
        200,
      );
      expect(res.body.stepProgressionMode).toBe(
        StepProgressionModeEnum.SEQUENTIAL,
      );
    });

    it('validates the body', async () => {
      await update(teacher, publishedId, { unexpected: 1 }, 400);
    });

    it('keeps students and other teachers out', async () => {
      await update(student, publishedId, { title: 'Hacked' }, 403);
      await update(otherTeacher, publishedId, { title: 'Hacked' }, 403);
      await remove(student, publishedId, 403);
      await remove(otherTeacher, publishedId, 403);
      await remove(await guest(app), publishedId, 401);
    });

    it('returns 404 for an assignment that does not exist', async () => {
      await update(teacher, 99999, { title: 'Ghost' }, 404);
      await remove(teacher, 99999, 404);
    });

    it('lets only the teacher delete, after which it is gone', async () => {
      const created = await create(
        teacher,
        { title: 'Temporary', course_id: courseId },
        201,
      );
      await remove(ta, created.body.id, 403);
      await remove(teacher, created.body.id, 200);
      await teacher.get(`/api/assignments/${created.body.id}`).expect(404);
    });
  });
});
