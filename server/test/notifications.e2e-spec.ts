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
import { AnnounceAssignmentsJob } from '../src/notifications/jobs/announceAssignments.job';
import {
  NOTIFICATION_RETENTION_DAYS,
  PruneNotificationsJob,
} from '../src/notifications/jobs/pruneNotifications.job';
import { Notification } from '../src/notifications/entities/notification.entity';
import { EventNotificationsService } from '../src/notifications/event-notifications.service';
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
    preferences: {
      type: NotificationType;
      emailEnabled?: boolean;
      inAppEnabled?: boolean;
    }[],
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
      ...[
        NotificationType.DUE_REMINDER,
        NotificationType.GRADE_POSTED,
        NotificationType.ASSIGNMENT_GRADED,
      ].map((type) => ({ type, emailEnabled: false, inAppEnabled: false })),
    ]);
  });

  beforeEach(async () => {
    mail.clear();
    await ctx.orm.em.fork().nativeDelete(Notification, {});
  });

  /** What the user has in the app, newest first */
  const inbox = async (user: User) =>
    await ctx.orm.em
      .fork()
      .find(Notification, { user: user.id }, { orderBy: { id: 'desc' } });
  const titlesOf = async (user: User) =>
    (await inbox(user)).map((n) => n.title);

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
          res.body as {
            preferences: {
              type: string;
              inAppEnabled: boolean;
              emailEnabled: boolean | null;
            }[];
          }
        ).preferences.map((p) => [p.type, p.inAppEnabled, p.emailEnabled]),
      ).toEqual([
        ['DUE_REMINDER', true, true],
        ['GRADE_POSTED', true, true],
        ['ASSIGNMENT_GRADED', true, true],
        ['NEW_ASSIGNMENT', true, null],
        ['DUE_DATE_CHANGED', true, null],
        ['COURSE_ADDED', true, null],
      ]);

      const saved = await setPreferences(student, [
        { type: NotificationType.GRADE_POSTED, emailEnabled: false },
      ]);
      expect(
        (saved.body as { preferences: object[] }).preferences[1],
      ).toMatchObject({
        type: 'GRADE_POSTED',
        emailEnabled: false,
        inAppEnabled: true,
      });
      // The other channel is a choice of its own
      const both = await setPreferences(student, [
        { type: NotificationType.GRADE_POSTED, inAppEnabled: false },
      ]);
      expect(
        (both.body as { preferences: object[] }).preferences[1],
      ).toMatchObject({ emailEnabled: false, inAppEnabled: false });
      await setPreferences(student, [
        {
          type: NotificationType.GRADE_POSTED,
          emailEnabled: true,
          inAppEnabled: true,
        },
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
        [{ type: NotificationType.JOB_FAILED, inAppEnabled: true }],
        400,
      );
      await setPreferences(
        ta,
        [{ type: NotificationType.ACCOUNT_SECURITY, inAppEnabled: false }],
        400,
      );
      await setPreferences(
        ta,
        [{ type: NotificationType.NEW_ASSIGNMENT, emailEnabled: true }],
        400,
      );
      await setPreferences(
        ta,
        [{ type: 'NOT_A_TYPE' as NotificationType, inAppEnabled: true }],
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

      // The unverified student isn't emailed, but sees it in the app
      expect(result).toEqual({ assignments: 1, emails: 1, inApp: 2 });
      expect(await titlesOf(busyStudent)).toEqual(['Due Soon is due soon']);
      expect(await titlesOf(unverifiedStudent)).toHaveLength(1);
      expect(await titlesOf(mutedStudent)).toEqual([]);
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
        inApp: 0,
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
      // The one in the app went through the first time, so only the email is tried again
      await expect(notify()).resolves.toEqual({ email: false, inApp: true });
      await expect(notify()).resolves.toEqual({ email: true, inApp: false });
      await expect(notify()).resolves.toEqual({ email: false, inApp: false });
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

      expect(result).toMatchObject({ emails: 2, inApp: 2 });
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
        inApp: 0,
      });
    });
  });

  describe('the list in the app', () => {
    interface ListBody {
      items: { id: number; title: string; isRead: boolean }[];
      nextBefore: number | null;
    }

    it('pages newest first, and marks as read only what is theirs', async () => {
      const em = ctx.orm.em.fork();
      for (let i = 1; i <= 5; i++) {
        em.create(Notification, {
          user: busyStudent.id,
          type: NotificationType.COURSE_ADDED,
          course: course.id,
          title: `Number ${i}`,
        });
      }
      await em.flush();
      const student = await loginAs(app, busyStudent.email);
      const other = await loginAs(app, doneStudent.email);
      const list = async (query: string) =>
        (await student.get(`/api/notifications?${query}`).expect(200))
          .body as ListBody;
      const unread = async () =>
        (
          (await student.get('/api/notifications/unread-count').expect(200))
            .body as { count: number }
        ).count;

      const first = await list('limit=3');
      expect(first.items.map((n) => n.title)).toEqual([
        'Number 5',
        'Number 4',
        'Number 3',
      ]);
      expect(first.items[0]).toMatchObject({ courseTitle: 'Notify Course' });
      const last = await list(`limit=3&before=${first.nextBefore}`);
      expect(last.items.map((n) => n.title)).toEqual(['Number 2', 'Number 1']);
      expect(last.nextBefore).toBeNull();
      expect(await unread()).toBe(5);

      const { id } = first.items[0];
      await other
        .post(`/api/notifications/${id}/read`)
        .set('X-CSRF-Token', await csrf(other))
        .expect(404);
      for (let i = 0; i < 2; i++) {
        await student
          .post(`/api/notifications/${id}/read`)
          .set('X-CSRF-Token', await csrf(student))
          .expect(204);
      }
      expect(await unread()).toBe(4);
      expect((await list('unreadOnly=true')).items).toHaveLength(4);

      await student
        .post('/api/notifications/read-all')
        .set('X-CSRF-Token', await csrf(student))
        .expect(204);
      expect(await unread()).toBe(0);
      // The newest one counts even when it's read, so reading doesn't look like an arrival
      const count = await student.get('/api/notifications/unread-count');
      expect(count.body).toEqual({ count: 0, newestId: id });
      const none = await other.get('/api/notifications/unread-count');
      expect(none.body).toEqual({ count: 0, newestId: null });
      expect((await list('')).items.every((n) => n.isRead)).toBe(true);
    });

    it('is only for signed-in users, and refuses a bad page size', async () => {
      const student = await loginAs(app, busyStudent.email);
      await student.get('/api/notifications?limit=500').expect(400);
    });

    it('drops old ones', async () => {
      const em = ctx.orm.em.fork();
      const day = 24 * HOUR_MS;
      for (const age of [1, NOTIFICATION_RETENTION_DAYS + 1]) {
        em.create(Notification, {
          user: busyStudent.id,
          type: NotificationType.COURSE_ADDED,
          title: `${age} days old`,
          createdAt: new Date(Date.now() - age * day),
        });
      }
      await em.flush();
      await expect(
        app.get(PruneNotificationsJob).run(ctx.orm.em.fork()),
      ).resolves.toEqual({ notifications: 1 });
      expect(await titlesOf(busyStudent)).toEqual(['1 days old']);
    });
  });

  describe('events that are not emailed', () => {
    const inHours = (hours: number) => new Date(Date.now() + hours * HOUR_MS);
    const patchAssignment = async (id: number, body: object) =>
      teacher
        .patch(`/api/assignments/${id}`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send(body)
        .expect(200);

    afterEach(() => expect(mail.sent).toEqual([]));

    it('announces an assignment once, when it is published', async () => {
      const em = ctx.orm.em.fork();
      const { id } = await seedAssignment(em, course, {
        title: 'Fresh',
        visableToStudents: false,
        due_date: inHours(100),
      });
      await patchAssignment(id, { title: 'Fresh Lab' });
      expect(await inbox(busyStudent)).toEqual([]);

      await patchAssignment(id, { visableToStudents: true });
      const [notification] = await inbox(busyStudent);
      expect(notification).toMatchObject({
        type: NotificationType.NEW_ASSIGNMENT,
        link: `/student/courses/${course.id}/assignments/${id}`,
      });
      expect(notification.title).toContain('Fresh Lab');
      expect(notification.dueAt).toBeInstanceOf(Date);
      expect(await inbox(taUser)).toEqual([]);

      await patchAssignment(id, { visableToStudents: false });
      await patchAssignment(id, { visableToStudents: true });
      expect(await inbox(busyStudent)).toHaveLength(1);
    });

    it('announces a scheduled assignment when it opens', async () => {
      const em = ctx.orm.em.fork();
      const opensAt = inHours(48);
      await seedAssignment(em, course, {
        title: 'Scheduled',
        open_date: opensAt,
      });
      const job = app.get(AnnounceAssignmentsJob);
      await job.run(ctx.orm.em.fork());
      expect((await titlesOf(busyStudent)).join()).not.toContain('Scheduled');

      const later = new Date(opensAt.getTime() + HOUR_MS);
      await job.run(ctx.orm.em.fork(), later);
      expect((await titlesOf(busyStudent)).join()).toContain('Scheduled');
      await expect(job.run(ctx.orm.em.fork(), later)).resolves.toEqual({
        assignments: 0,
      });
    });

    it('tells students a due date moved, except ones with their own', async () => {
      const em = ctx.orm.em.fork();
      const { id } = await seedAssignment(em, course, {
        title: 'Moving',
        due_date: inHours(100),
        announcedAt: new Date(),
      });
      const setOwn = async (dueDate: Date) =>
        teacher
          .put(
            `/api/assignments/${id}/students/${doneStudent.id}/due-date-override`,
          )
          .set('X-CSRF-Token', await csrf(teacher))
          .send({ dueDate: dueDate.toISOString() })
          .expect(204);
      const own = inHours(200);
      await setOwn(own);
      await setOwn(own);
      const extension = await inbox(doneStudent);
      expect(extension.map((n) => [n.type, n.dueAt])).toEqual([
        [NotificationType.DUE_DATE_CHANGED, own],
      ]);
      expect(await inbox(busyStudent)).toEqual([]);

      const moved = inHours(150);
      await patchAssignment(id, { due_date: moved.toISOString() });
      await patchAssignment(id, { due_date: moved.toISOString() });
      expect((await inbox(busyStudent)).map((n) => n.dueAt)).toEqual([moved]);
      expect(await inbox(doneStudent)).toHaveLength(1);
    });

    it('tells a student about a grade the teacher set', async () => {
      const em = ctx.orm.em.fork();
      const assignment = await seedAssignment(em, course, { title: 'Set' });
      await seedStep(em, assignment, stepTypes());
      await teacher
        .put(
          `/api/assignments/${assignment.id}/students/${busyStudent.id}/grade-override`,
        )
        .set('X-CSRF-Token', await csrf(teacher))
        .send({ grade: 9 })
        .expect(204);
      expect((await inbox(busyStudent)).map((n) => n.type)).toEqual([
        NotificationType.GRADE_POSTED,
      ]);
    });

    it('tells graders the autograder failed, once a day for each step', async () => {
      const em = ctx.orm.em.fork();
      const assignment = await seedAssignment(em, course, { title: 'Broken' });
      const step = await seedStep(em, assignment, stepTypes());
      const events = app.get(EventNotificationsService);
      for (const student of [busyStudent, doneStudent]) {
        const submission = await seedSubmission(
          em,
          await seedSolution(em, student, step),
        );
        await events.notifyGradingFailed(submission.id);
      }
      // A TA's own run is not a student's problem
      const otherStep = await seedStep(em, assignment, stepTypes(), {
        order: 2,
      });
      const own = await seedSubmission(
        em,
        await seedSolution(em, taUser, otherStep),
      );
      await events.notifyGradingFailed(own.id);

      const [forTeacher, ...rest] = await inbox(teacherUser);
      expect(rest).toEqual([]);
      expect(forTeacher.link).toMatch(/^\/teacher\/submissions\/\d+$/);
      expect((await inbox(taUser)).map((n) => n.link)).toEqual([
        expect.stringMatching(/^\/ta\/submissions\/\d+$/),
      ]);
    });

    it('tells a student they were added to a course', async () => {
      const em = ctx.orm.em.fork();
      const added = await seedUser(em, Role.STUDENT, 'notify.added');
      await teacher
        .post(`/api/courses/${course.id}/member`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send({ userId: added.id, role: CourseMembershipRole.STUDENT })
        .expect(201);
      expect((await inbox(added)).map((n) => n.link)).toEqual([
        `/student/courses/${course.id}`,
      ]);
    });
  });

  describe('muting a course', () => {
    it('stops its notifications and emails, except for grades and due date reminders', async () => {
      const mute = async (user: User, muted: boolean, status = 200) => {
        const agent = await loginAs(app, user.email);
        const res = await agent
          .put(`/api/courses/${course.id}/mute`)
          .set('X-CSRF-Token', await csrf(agent))
          .send({ muted })
          .expect(status);
        if (status !== 200) return;
        expect(res.body).toEqual({ muted });
        await agent
          .get(`/api/courses/${course.id}/mute`)
          .expect(200, { muted });
      };
      const em = ctx.orm.em.fork();
      const outsider = await seedUser(em, Role.STUDENT, 'notify.outsider');
      await mute(outsider, true, 404);
      // Again changes nothing
      await mute(busyStudent, true);
      await mute(busyStudent, true);
      await mute(teacherUser, true);

      const assignment = await seedAssignment(em, course, {
        title: 'Quiet',
        due_date: new Date(Date.now() + 5 * HOUR_MS),
      });
      const step = await seedStep(em, assignment, stepTypes());
      const submission = await seedSubmission(
        em,
        await seedSolution(em, busyStudent, step),
        { status: GradingStatusEnum.AWAITING_REVIEW },
      );
      const events = app.get(EventNotificationsService);
      await events.announceAssignment(assignment.id);
      expect(await inbox(busyStudent)).toEqual([]);
      expect(await inbox(doneStudent)).toHaveLength(1);

      await events.notifyGradingFailed(submission.id);
      // A day no other test sent a summary for
      await app
        .get(SendGradingDigestJob)
        .run(ctx.orm.em.fork(), new Date('2098-01-01T12:00:00Z'));
      expect(await inbox(teacherUser)).toEqual([]);
      expect(await inbox(taUser)).toHaveLength(2);
      const summaries = mail.sent.filter(
        (m) => m.template === 'grading-digest',
      );
      expect(summaries.map((m) => m.to)).toEqual([taUser.email]);

      await app.get(SendDueRemindersJob).run(ctx.orm.em.fork());
      await events.notifyStepGradeChanged(step.id, busyStudent.id, 5);
      expect((await inbox(busyStudent)).map((n) => n.type)).toEqual([
        NotificationType.GRADE_POSTED,
        NotificationType.DUE_REMINDER,
      ]);

      await mute(busyStudent, false);
      await mute(teacherUser, false);
      await events.notifyExtraAttempts(step.id, busyStudent.id, 1);
      expect(await inbox(busyStudent)).toHaveLength(3);
    });
  });
});
