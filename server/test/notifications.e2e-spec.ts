import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { createTestApp, TestApp } from './helpers/app';
import { Agent, csrf, loginAs } from './helpers/auth';
import {
  enroll,
  LookupTypes,
  seedAssignment,
  seedCourse,
  seedLookupTypes,
  seedSolution,
  seedStep,
  seedSubmission,
  seedUser,
} from './helpers/factories';
import { captureMail, CapturedMail } from './helpers/mail';
import { Course } from '../src/courses/entities/course.entity';
import { User } from '../src/users/entities/user.entity';
import { Role } from '../src/users/enums/role.enum';
import { CourseMembershipRole } from '../src/courses/enums/course-membership-role.enum';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { GradingStatusEnum } from '../src/submissions/enums/gradingStatus.enum';
import { SendDueRemindersJob } from '../src/notifications/jobs/sendDueReminders.job';
import { SendGradingDigestJob } from '../src/notifications/jobs/sendGradingDigest.job';
import { NotificationType } from '../src/notifications/notificationTypes';

const HOUR_MS = 60 * 60 * 1000;

describe('Notifications (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let mail: CapturedMail;
  let types: LookupTypes;

  let teacherUser: User;
  let teacher: Agent;
  let taUser: User;
  let doneStudent: User;
  let busyStudent: User;
  let mutedStudent: User;
  let unverifiedStudent: User;
  let course: Course;

  const stepTypes = () => ({
    gradingType: types.grading[GradingTypeEnum.NONE],
    submissionType: types.submission[SubmissionTypeEnum.PlainText],
  });

  const setPreferences = async (
    agent: Agent,
    preferences: { type: NotificationType; enabled: boolean }[],
    status = 200,
  ) =>
    agent
      .patch('/api/notifications/preferences')
      .set('X-CSRF-Token', await csrf(agent))
      .send({ preferences })
      .expect(status);

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    mail = captureMail(app);
    const em = ctx.orm.em.fork();
    types = await seedLookupTypes(em);

    teacherUser = await seedUser(em, Role.TEACHER, 'notify.teacher');
    taUser = await seedUser(em, Role.STUDENT, 'notify.ta');
    doneStudent = await seedUser(em, Role.STUDENT, 'notify.done');
    busyStudent = await seedUser(em, Role.STUDENT, 'notify.busy');
    mutedStudent = await seedUser(em, Role.STUDENT, 'notify.muted');
    unverifiedStudent = await seedUser(em, Role.STUDENT, 'notify.unverified');
    unverifiedStudent.emailVerifiedAt = null;
    await em.flush();

    course = await seedCourse(em, teacherUser, 'Notify Course');
    await enroll(em, course, taUser, CourseMembershipRole.TEACHING_ASSISTANT);
    for (const s of [
      doneStudent,
      busyStudent,
      mutedStudent,
      unverifiedStudent,
    ]) {
      await enroll(em, course, s);
    }

    teacher = await loginAs(app, teacherUser.email);
    await setPreferences(await loginAs(app, mutedStudent.email), [
      { type: NotificationType.DUE_REMINDER, enabled: false },
      { type: NotificationType.GRADE_POSTED, enabled: false },
    ]);
  });

  beforeEach(() => mail.clear());

  afterAll(async () => {
    mail.restore();
    await ctx.close();
  });

  describe('preferences', () => {
    it("lists a student's notifications, on until they turn one off", async () => {
      const student = await loginAs(app, busyStudent.email);
      const res = await student
        .get('/api/notifications/preferences')
        .expect(200);
      expect(res.body).toMatchObject({ emailVerified: true });
      expect(
        (
          res.body as { preferences: { type: string; enabled: boolean }[] }
        ).preferences.map((p) => [p.type, p.enabled]),
      ).toEqual([
        ['DUE_REMINDER', true],
        ['GRADE_POSTED', true],
      ]);

      const saved = await setPreferences(student, [
        { type: NotificationType.GRADE_POSTED, enabled: false },
      ]);
      expect(
        (saved.body as { preferences: object[] }).preferences[1],
      ).toMatchObject({
        type: 'GRADE_POSTED',
        enabled: false,
      });
      await setPreferences(student, [
        { type: NotificationType.GRADE_POSTED, enabled: true },
      ]);
    });

    it('gives a TA the grading summary too, and refuses ones not for the account', async () => {
      const ta = await loginAs(app, taUser.email);
      const res = await ta.get('/api/notifications/preferences').expect(200);
      expect(
        (res.body as { preferences: { type: string }[] }).preferences.map(
          (p) => p.type,
        ),
      ).toContain('GRADING_DIGEST');

      await setPreferences(
        ta,
        [{ type: NotificationType.JOB_FAILED, enabled: true }],
        400,
      );
      await setPreferences(
        ta,
        [{ type: 'NOT_A_TYPE' as NotificationType, enabled: true }],
        400,
      );
    });
  });

  describe('due date reminders', () => {
    it('emails verified students with work left once per due date, if they want them', async () => {
      const em = ctx.orm.em.fork();
      const now = new Date();
      const assignment = await seedAssignment(em, course, {
        title: 'Due Soon',
        due_date: new Date(now.getTime() + 6 * HOUR_MS),
      });
      // Too far off, hidden, or closed: none is reminded about
      await seedAssignment(em, course, {
        title: 'Next Week',
        due_date: new Date(now.getTime() + 7 * 24 * HOUR_MS),
      });
      await seedAssignment(em, course, {
        title: 'Hidden',
        visableToStudents: false,
        due_date: new Date(now.getTime() + 6 * HOUR_MS),
      });
      await seedAssignment(em, course, {
        title: 'Closed Early',
        isClosed: true,
        due_date: new Date(now.getTime() + 6 * HOUR_MS),
      });
      const step = await seedStep(em, assignment, stepTypes());
      await seedSolution(em, doneStudent, step, { isComplete: true });

      const job = app.get(SendDueRemindersJob);
      const result = await job.run(ctx.orm.em.fork(), now);

      expect(result).toEqual({ assignments: 1, emails: 1 });
      expect(mail.sent.map((m) => m.to)).toEqual([busyStudent.email]);
      expect(mail.last('due-reminder').data).toMatchObject({
        assignmentTitle: 'Due Soon',
        courseTitle: 'Notify Course',
        link: expect.stringContaining(
          `/student/courses/${course.id}/assignments/${assignment.id}`,
        ) as string,
      });

      // The next run doesn't send it again
      await expect(job.run(ctx.orm.em.fork(), now)).resolves.toEqual({
        assignments: 1,
        emails: 0,
      });
    });
  });

  describe('grades', () => {
    it('emails the student when a teacher grades their submission', async () => {
      const em = ctx.orm.em.fork();
      const assignment = await seedAssignment(em, course, { title: 'Graded' });
      const step = await seedStep(em, assignment, stepTypes(), {
        title: 'Essay',
        completionCriterion: undefined,
      });
      const submitted = async (student: User) =>
        seedSubmission(em, await seedSolution(em, student, step));

      const busy = await submitted(busyStudent);
      const muted = await submitted(mutedStudent);

      for (const submission of [busy, muted]) {
        await teacher
          .patch(`/api/submissions/${submission.id}`)
          .set('X-CSRF-Token', await csrf(teacher))
          .send({ grade: 7, feedback_html: '<p>Good start</p>' })
          .expect(200);
      }

      expect(mail.sent.map((m) => m.to)).toEqual([busyStudent.email]);
      expect(mail.last('grade-posted').data).toMatchObject({
        stepTitle: 'Essay',
        assignmentTitle: 'Graded',
        grade: 7,
        points: 10,
        hasFeedback: true,
      });
    });
  });

  describe('grading summary', () => {
    it('emails the teacher and TA what is waiting, once a day', async () => {
      const em = ctx.orm.em.fork();
      const assignment = await seedAssignment(em, course, { title: 'Digest' });
      const step = await seedStep(em, assignment, stepTypes());
      await seedSubmission(em, await seedSolution(em, doneStudent, step), {
        status: GradingStatusEnum.AWAITING_REVIEW,
      });

      const job = app.get(SendGradingDigestJob);
      const now = new Date();
      const result = await job.run(ctx.orm.em.fork(), now);

      expect(result.emails).toBe(2);
      const toTeacher = mail.last('grading-digest', teacherUser.email);
      expect(toTeacher.data).toMatchObject({
        courses: [
          {
            title: 'Notify Course',
            awaitingReview: expect.any(Number) as number,
            link: expect.stringContaining(
              `/teacher/courses/${course.id}`,
            ) as string,
          },
        ],
      });
      expect(mail.last('grading-digest', taUser.email).data).toMatchObject({
        courses: [
          expect.objectContaining({
            link: expect.stringContaining(`/ta/courses/${course.id}`) as string,
          }),
        ],
      });

      await expect(job.run(ctx.orm.em.fork(), now)).resolves.toMatchObject({
        emails: 0,
      });
    });
  });
});
