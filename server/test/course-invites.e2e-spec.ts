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
import { enroll, seedCourse, seedUser } from './helpers/factories';
import { captureMail } from './helpers/mail';
import { Course } from '../src/courses/entities/course.entity';
import { CourseInvite } from '../src/courses/entities/course-invite.entity';
import { CourseMembership } from '../src/courses/entities/course-membership.entity';
import { User } from '../src/users/entities/user.entity';
import { Role } from '../src/users/enums/role.enum';
import { CourseMembershipRole } from '../src/courses/enums/course-membership-role.enum';

interface InviteBody {
  id: number;
  email: string;
  role: string;
}

describe('Course invites (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;

  let teacherUser: User;
  let teacher: Agent;
  let otherTeacher: Agent;
  let ta: Agent;
  let student: Agent;
  let studentUser: User;
  let course: Course;

  const invite = async (
    agent: Agent,
    emails: string[],
    status: number,
    courseId = course.id,
  ) =>
    agent
      .post(`/api/courses/${courseId}/invites`)
      .set('X-CSRF-Token', await csrf(agent))
      .send({ emails })
      .expect(status);

  const invitedEmails = async (agent: Agent) =>
    (
      (await agent.get(`/api/courses/${course.id}/invites`).expect(200))
        .body as InviteBody[]
    ).map((i) => i.email);

  const coursesOf = async (agent: Agent) =>
    (
      (await agent.get('/api/courses').expect(200)).body as { id: number }[]
    ).map((c) => c.id);

  const countInvites = (email: string) =>
    ctx.orm.em.fork().count(CourseInvite, { email });

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    const em = ctx.orm.em.fork();

    teacherUser = await seedUser(em, Role.TEACHER, 'invites.teacher');
    const otherTeacherUser = await seedUser(em, Role.TEACHER, 'invites.other');
    const taUser = await seedUser(em, Role.STUDENT, 'invites.ta');
    studentUser = await seedUser(em, Role.STUDENT, 'invites.student');
    course = await seedCourse(em, teacherUser, 'Invites Course');
    await enroll(em, course, taUser, CourseMembershipRole.TEACHING_ASSISTANT);
    await enroll(em, course, studentUser);

    teacher = await loginAs(app, teacherUser.email);
    otherTeacher = await loginAs(app, otherTeacherUser.email);
    ta = await loginAs(app, taUser.email);
    student = await loginAs(app, studentUser.email);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('emails the invite, and adds the student once they register and verify their email', async () => {
    const mail = captureMail(app);
    try {
      const email = uniqueEmail('invites.new');
      const res = await invite(teacher, [email.toUpperCase()], 201);
      expect(res.body).toEqual([
        { email: email.toUpperCase(), status: 'INVITED' },
      ]);
      expect(await invitedEmails(teacher)).toContain(email);
      expect(mail.last('course-invite', email).data).toMatchObject({
        courseTitle: 'Invites Course',
        link: expect.stringContaining(
          `/register?email=${encodeURIComponent(email)}`,
        ) as string,
      });

      // Signs up with different capitals than the teacher typed
      await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({
          email: `I${email.slice(1)}`,
          password: TEST_PASSWORD,
          firstName: 'Ada',
          lastName: 'Lovelace',
        })
        .expect(201);
      const agent = await loginAs(app, email);
      // Not yet: anyone could have typed this email at sign-up (issue #16)
      expect(await coursesOf(agent)).toEqual([]);
      expect(await invitedEmails(teacher)).toContain(email);

      await request(app.getHttpServer())
        .post('/api/auth/verify-email')
        .send({ token: mail.tokenFrom('verify-email', email) })
        .expect(200);
      expect(await coursesOf(agent)).toEqual([course.id]);
      expect(await invitedEmails(teacher)).not.toContain(email);
    } finally {
      mail.restore();
    }
  });

  it('refuses an email that already has an account', async () => {
    const typed = studentUser.email.toUpperCase();
    const res = await invite(teacher, [typed], 201);
    expect(res.body).toEqual([{ email: typed, status: 'HAS_ACCOUNT' }]);
    expect(await countInvites(studentUser.email)).toBe(0);
  });

  it('reports repeats and invalid emails without failing the rest', async () => {
    const email = uniqueEmail('invites.repeat');
    await invite(teacher, [email], 201);
    const res = await invite(
      teacher,
      [email, 'nope', uniqueEmail('invites.ok')],
      201,
    );
    expect((res.body as { status: string }[]).map((r) => r.status)).toEqual([
      'ALREADY_INVITED',
      'INVALID',
      'INVITED',
    ]);
  });

  it('claims at sign-in an invite that slipped in after the account was created', async () => {
    const em = ctx.orm.em.fork();
    const user = await seedUser(em, Role.STUDENT, 'invites.late');
    // As if the teacher's "has an account" check ran just before the account was saved
    em.create(CourseInvite, { course: course.id, email: user.email });
    await em.flush();

    const agent = await loginAs(app, user.email);
    expect(await coursesOf(agent)).toEqual([course.id]);
    expect(await countInvites(user.email)).toBe(0);
  });

  it('drops the invites when the account is made as a teacher', async () => {
    const email = uniqueEmail('invites.teacheracct');
    await invite(teacher, [email], 201);

    const admin = await seedUser(
      ctx.orm.em.fork(),
      Role.PLATFORM_ADMIN,
      'invites.admin',
    );
    const adminAgent = await loginAs(app, admin.email);
    await adminAgent
      .post('/api/users/teacher')
      .set('X-CSRF-Token', await csrf(adminAgent))
      .send({
        email,
        password: TEST_PASSWORD,
        firstName: 'Grace',
        lastName: 'Hopper',
      })
      .expect(201);

    expect(await countInvites(email)).toBe(0);
    expect(
      await ctx.orm.em.fork().count(CourseMembership, { user: { email } }),
    ).toBe(0);
  });

  it("keeps the invites when a staff account's email is changed to an invited one", async () => {
    const email = uniqueEmail('invites.staffemail');
    await invite(teacher, [email], 201);

    const em = ctx.orm.em.fork();
    const admin = await seedUser(em, Role.PLATFORM_ADMIN, 'invites.admin2');
    const staff = await seedUser(em, Role.TEACHER, 'invites.staff');
    const adminAgent = await loginAs(app, admin.email);
    await adminAgent
      .patch(`/api/users/${staff.id}/email`)
      .set('X-CSRF-Token', await csrf(adminAgent))
      .send({ email })
      .expect(200);

    expect(await countInvites(email)).toBe(1);
  });

  it('lets the teacher cancel an invite', async () => {
    const email = uniqueEmail('invites.cancel');
    await invite(teacher, [email], 201);
    const listed = await teacher
      .get(`/api/courses/${course.id}/invites`)
      .expect(200);
    const target = (listed.body as InviteBody[]).find((i) => i.email === email);
    expect(target).toBeDefined();

    await otherTeacher
      .delete(`/api/courses/invites/${target?.id}`)
      .set('X-CSRF-Token', await csrf(otherTeacher))
      .expect(404);
    await teacher
      .delete(`/api/courses/invites/${target?.id}`)
      .set('X-CSRF-Token', await csrf(teacher))
      .expect(200);
    expect(await countInvites(email)).toBe(0);
  });

  it('lets TAs see the invites but not change them', async () => {
    await ta.get(`/api/courses/${course.id}/invites`).expect(200);
    await invite(ta, [uniqueEmail('invites.byta')], 403);
  });

  it('keeps students and other teachers out', async () => {
    await student.get(`/api/courses/${course.id}/invites`).expect(403);
    await invite(student, [uniqueEmail('invites.bystudent')], 403);
    await otherTeacher.get(`/api/courses/${course.id}/invites`).expect(403);
    await invite(otherTeacher, [uniqueEmail('invites.byother')], 404);
  });

  it('validates the list itself', async () => {
    await invite(teacher, [], 400);
    await invite(
      teacher,
      Array.from({ length: 201 }, (_, i) => `bulk${i}@test.local`),
      400,
    );
  });

  it('deletes the invites along with the course', async () => {
    const doomed = await seedCourse(
      ctx.orm.em.fork(),
      teacherUser,
      'Doomed Course',
    );
    const email = uniqueEmail('invites.doomed');
    await invite(teacher, [email], 201, doomed.id);

    await teacher
      .delete(`/api/courses/${doomed.id}`)
      .set('X-CSRF-Token', await csrf(teacher))
      .expect(200);
    expect(await countInvites(email)).toBe(0);
  });
});
