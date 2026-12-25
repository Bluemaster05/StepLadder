import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { EntityManager } from '@mikro-orm/postgresql';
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
import { NotificationsService } from '../src/notifications/notifications.service';
import { GradingWorkerModule } from '../src/grading-worker.module';
import { GradingWorker } from '../src/submissions/grading-worker.service';
import { MailService } from '../src/mail/mail.service';
import { Submission } from '../src/submissions/entities/submission.entity';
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
      { type: NotificationType.ASSIGNMENT_GRADED, enabled: false },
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
        ['ASSIGNMENT_GRADED', true],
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
      // Still to do, so the assignment isn't fully graded
      await seedStep(
        em,
        assignment,
        {
          ...stepTypes(),
          gradingType: types.grading[GradingTypeEnum.CHECKOFF],
        },
        { order: 2 },
      );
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

  describe('fully graded assignments', () => {
    const gradedStepTypes = () => ({
      ...stepTypes(),
      gradingType: types.grading[GradingTypeEnum.CHECKOFF],
    });
    const grade = async (id: number, value: number) =>
      teacher
        .patch(`/api/submissions/${id}`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send({ grade: value })
        .expect(200);
    const twoSteps = async (title: string, student: User) => {
      const em = ctx.orm.em.fork();
      const assignment = await seedAssignment(em, course, { title });
      const submissions: number[] = [];
      const steps: number[] = [];
      for (const order of [1, 2]) {
        const step = await seedStep(em, assignment, gradedStepTypes(), {
          title: `Part ${order}`,
          order,
        });
        const submission = await seedSubmission(
          em,
          await seedSolution(em, student, step),
        );
        steps.push(step.id);
        submissions.push(submission.id);
      }
      // Students can't see a draft, so it isn't waited for
      await seedStep(em, assignment, gradedStepTypes(), {
        order: 3,
        isDraft: true,
      });
      return { assignment, submissions, steps };
    };

    it('sends one email with every grade when the last step is graded, once', async () => {
      const { assignment, submissions } = await twoSteps('Whole', busyStudent);

      await grade(submissions[0], 6);
      expect(mail.sent.map((m) => m.template)).toEqual(['grade-posted']);
      mail.clear();

      await grade(submissions[1], 9);
      expect(mail.sent.map((m) => [m.template, m.to])).toEqual([
        ['assignment-graded', busyStudent.email],
      ]);
      expect(mail.last('assignment-graded').data).toMatchObject({
        assignmentTitle: 'Whole',
        courseTitle: 'Notify Course',
        grade: 15,
        points: 20,
        steps: [
          { title: 'Part 1', grade: 6, points: 10 },
          { title: 'Part 2', grade: 9, points: 10 },
        ],
        link: expect.stringContaining(
          `/student/courses/${course.id}/assignments/${assignment.id}`,
        ) as string,
      });
      mail.clear();

      // A changed grade is an ordinary grade email
      await grade(submissions[1], 10);
      expect(mail.sent.map((m) => m.template)).toEqual(['grade-posted']);
    });

    it("counts a grade the teacher sets in place of the work's", async () => {
      const { submissions, steps } = await twoSteps('Overridden', busyStudent);
      await grade(submissions[0], 6);
      mail.clear();

      await teacher
        .put(`/api/steps/${steps[1]}/students/${busyStudent.id}/grade-override`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send({ grade: 4 })
        .expect(204);

      expect(mail.last('assignment-graded').data).toMatchObject({ grade: 10 });
    });

    it('skips people who turned it off, are unverified or are not students in the course', async () => {
      for (const person of [mutedStudent, unverifiedStudent, taUser]) {
        const { submissions } = await twoSteps('Quiet', person);
        for (const id of submissions) await grade(id, 5);
      }
      expect(mail.sent.map((m) => m.template)).not.toContain(
        'assignment-graded',
      );
    });

    it('is queued by the grading worker process when the autograder grades the last step', async () => {
      const { submissions } = await twoSteps('Autograded', busyStudent);
      await grade(submissions[0], 6);

      // What src/worker.ts runs, but never started, so it takes no jobs
      const workerModule = await Test.createTestingModule({
        imports: [GradingWorkerModule],
      }).compile();
      try {
        const send = vi
          .spyOn(workerModule.get(MailService), 'send')
          .mockResolvedValue(true);
        await workerModule
          .get(GradingWorker)
          .applyGrade(
            submissions[1],
            8,
            '',
            workerModule.get(EntityManager).fork(),
          );
        expect(send).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({
            template: 'assignment-graded',
            to: busyStudent.email,
            data: expect.objectContaining({ grade: 14 }) as unknown,
          }),
        );
      } finally {
        await workerModule.close();
      }
    });

    it('tries again on the next grade when the email could not be queued', async () => {
      const { assignment } = await twoSteps('Retry', doneStudent);
      const em = ctx.orm.em.fork();
      await em.nativeUpdate(
        Submission,
        { solution: { user: doneStudent.id, step: { assignment } } },
        { status: GradingStatusEnum.GRADED, grade: 5 },
      );
      const notifications = app.get(NotificationsService);
      const notify = () =>
        notifications.notifyAssignmentGraded(assignment.id, doneStudent.id);

      vi.spyOn(app.get(MailService), 'send').mockResolvedValueOnce(false);
      await expect(notify()).resolves.toBe(false);
      await expect(notify()).resolves.toBe(true);
      await expect(notify()).resolves.toBe(false);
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
