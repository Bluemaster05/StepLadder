import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { EntityManager } from '@mikro-orm/core';
import { createTestApp, TestApp } from './helpers/app';
import { anonymous, csrf, guest, loginAs } from './helpers/auth';
import {
  enroll,
  seedAssignment,
  seedCourse,
  seedLookupTypes,
  seedSolution,
  seedStep,
  seedSubmission,
  seedUser,
} from './helpers/factories';
import { StepActivity } from '../src/analytics/entities/step-activity.entity';
import { Course } from '../src/courses/entities/course.entity';
import { CourseMembershipRole } from '../src/courses/enums/course-membership-role.enum';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { Step } from '../src/steps/entities/step.entity';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { Solution } from '../src/submissions/entities/solution.entity';
import { GradingStatusEnum } from '../src/submissions/enums/gradingStatus.enum';
import { User } from '../src/users/entities/user.entity';
import { Role } from '../src/users/enums/role.enum';

describe('Analytics (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let em: EntityManager;
  let teacher: User;
  let otherTeacher: User;
  let ta: User;
  let ann: User;
  let ben: User;
  let course: Course;
  let assignmentId: number;
  let readStep: Step;
  let codeStep: Step;
  let draftStep: Step;
  let hiddenStep: Step;

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    em = ctx.orm.em.fork();
    const types = await seedLookupTypes(em);
    const code = {
      gradingType: types.grading[GradingTypeEnum.AUTOGRADE],
      submissionType: types.submission[SubmissionTypeEnum.PlainText],
    };
    teacher = await seedUser(em, Role.TEACHER);
    otherTeacher = await seedUser(em, Role.TEACHER, 'other-teacher');
    ta = await seedUser(em, Role.STUDENT, 'ta');
    ann = await seedUser(em, Role.STUDENT, 'ann', {
      firstName: 'Ann',
      lastName: 'Adams',
    });
    ben = await seedUser(em, Role.STUDENT, 'ben', {
      firstName: 'Ben',
      lastName: 'Baker',
    });
    course = await seedCourse(em, teacher, 'Labs');
    await enroll(em, course, ta, CourseMembershipRole.TEACHING_ASSISTANT);
    for (const user of [ann, ben]) await enroll(em, course, user);

    const lab = await seedAssignment(em, course, { title: 'Lab 1' });
    assignmentId = lab.id;
    readStep = await seedStep(
      em,
      lab,
      {
        gradingType: types.grading[GradingTypeEnum.NONE],
        submissionType: types.submission[SubmissionTypeEnum.None],
      },
      { order: 1, points: 5 },
    );
    codeStep = await seedStep(em, lab, code, { order: 2, title: 'Code' });
    draftStep = await seedStep(em, lab, code, { order: 3, isDraft: true });
    const hidden = await seedAssignment(em, course, {
      title: 'Hidden',
      visableToStudents: false,
    });
    hiddenStep = await seedStep(em, hidden, code);

    // Ann: 4, then full points. Ben: 2, then grading failed
    const annCode = await seedSolution(em, ann, codeStep, { attempts: 2 });
    await seedSubmission(em, annCode, {
      grade: 4,
      status: GradingStatusEnum.GRADED,
      feedback_html: '<ul><li>❌ handles spaces</li></ul>',
    });
    await seedSubmission(em, annCode, {
      grade: 10,
      status: GradingStatusEnum.GRADED,
      feedback_html: '<p>All good</p>',
    });
    const benCode = await seedSolution(em, ben, codeStep, { attempts: 2 });
    await seedSubmission(em, benCode, {
      grade: 2,
      status: GradingStatusEnum.GRADED,
      feedback_html: '<ul><li>❌ handles spaces</li></ul>',
    });
    const failed = await seedSubmission(em, benCode, {
      status: GradingStatusEnum.ERROR,
    });
    failed.gradingError = 'Grading timed out';
    // Someone who left the course doesn't count
    const gone = await seedUser(em, Role.STUDENT, 'gone');
    const goneCode = await seedSolution(em, gone, codeStep, { attempts: 1 });
    await seedSubmission(em, goneCode, { grade: 0 });
    await em.flush();
  });

  afterAll(async () => {
    await ctx.close();
  });

  const activityOf = (user: User, step: Step) =>
    ctx.orm.em.fork().findOne(StepActivity, { user: user.id, step: step.id });

  async function sendActivity(user: User, step: Step, seconds: unknown) {
    const agent = await loginAs(app, user.email);
    return agent
      .post(`/api/steps/${step.id}/activity`)
      .set('X-CSRF-Token', await csrf(agent))
      .send({ seconds });
  }

  describe('recording time', () => {
    it('adds up, but never more than the time that passed', async () => {
      expect((await sendActivity(ann, codeStep, 0)).status).toBe(204);
      expect(await activityOf(ann, codeStep)).toMatchObject({
        activeSeconds: 0,
        visits: 1,
      });

      // As if the last call was two minutes ago
      await em
        .getConnection()
        .execute(
          `update step_activity set last_active_at = now() - interval '2 minutes'`,
        );
      await sendActivity(ann, codeStep, 60);
      // Straight after, so only the slack counts
      await sendActivity(ann, codeStep, 60);
      const row = await activityOf(ann, codeStep);
      const total = (row?.activeSeconds ?? 0) + (row?.reviewSeconds ?? 0);
      expect(total).toBeGreaterThanOrEqual(60);
      expect(total).toBeLessThan(75);
    });

    it('starts a new visit after a while away', async () => {
      await sendActivity(ben, codeStep, 0);
      await em
        .getConnection()
        .execute(
          `update step_activity set last_active_at = now() - interval '1 hour' where user_id = ?`,
          [ben.id],
        );
      await sendActivity(ben, codeStep, 0);
      expect(await activityOf(ben, codeStep)).toMatchObject({ visits: 2 });
    });

    it('counts time on a finished step apart', async () => {
      const solution = await em.findOneOrFail(Solution, {
        user: ann.id,
        step: codeStep.id,
      });
      solution.isComplete = true;
      await em.flush();
      const before = await activityOf(ann, codeStep);
      await em
        .getConnection()
        .execute(
          `update step_activity set last_active_at = now() - interval '2 minutes'`,
        );
      await sendActivity(ann, codeStep, 30);
      expect(await activityOf(ann, codeStep)).toMatchObject({
        activeSeconds: before?.activeSeconds,
        reviewSeconds: (before?.reviewSeconds ?? 0) + 30,
      });
    });

    it('ignores anyone who is not working on it as a student', async () => {
      for (const [user, step] of [
        [teacher, codeStep],
        [ta, codeStep],
        [otherTeacher, codeStep],
        [ann, draftStep],
        [ann, hiddenStep],
      ] as const) {
        expect((await sendActivity(user, step, 30)).status).toBe(204);
        expect(await activityOf(user, step)).toBeNull();
      }
      await em
        .getConnection()
        .execute('update course set archived_at = now() where id = ?', [
          course.id,
        ]);
      await sendActivity(ann, readStep, 30);
      expect(await activityOf(ann, readStep)).toBeNull();
      await em
        .getConnection()
        .execute('update course set archived_at = null where id = ?', [
          course.id,
        ]);
    });

    it('refuses odd amounts and visitors', async () => {
      for (const seconds of [-1, 500, 'a while', undefined]) {
        expect((await sendActivity(ann, codeStep, seconds)).status).toBe(400);
      }
      const visitor = await guest(app);
      await visitor
        .post(`/api/steps/${codeStep.id}/activity`)
        .set('X-CSRF-Token', await csrf(visitor))
        .send({ seconds: 5 })
        .expect(401);
    });
  });

  it('remembers when a step with nothing to hand in was marked done', async () => {
    const agent = await loginAs(app, ann.email);
    await agent
      .post(`/api/steps/${readStep.id}/complete`)
      .set('X-CSRF-Token', await csrf(agent))
      .expect(201);
    const solution = await ctx.orm.em
      .fork()
      .findOneOrFail(Solution, { user: ann.id, step: readStep.id });
    expect(solution.completedAt).toBeInstanceOf(Date);
  });

  describe('reading', () => {
    it('describes an assignment, without drafts or people who left', async () => {
      const agent = await loginAs(app, teacher.email);
      const { body } = await agent
        .get(`/api/assignments/${assignmentId}/analytics`)
        .query({ timeZone: 'America/New_York' })
        .expect(200);

      expect(body).toMatchObject({
        assignment: { id: assignmentId, title: 'Lab 1', courseTitle: 'Labs' },
        totalPoints: 15,
        studentCount: 2,
        startedCount: 2,
        finishedCount: 1,
        totalAttempts: 4,
        grades: { summary: { count: 2 } },
        finishedGrades: { summary: { count: 1, mean: 100 } },
      });
      expect(body.steps).toHaveLength(2);
      expect(body.steps[0]).toMatchObject({
        takesSubmission: false,
        completed: 1,
        score: null,
      });
      expect(body.steps[1]).toMatchObject({
        title: 'Code',
        attempted: 2,
        completed: 1,
        gradingErrors: 1,
        score: { mean: 60 },
      });
      expect(
        body.students.map((s: { lastName: string }) => s.lastName),
      ).toEqual(['Adams', 'Baker']);
      expect(body.activity.days).toHaveLength(1);
    });

    it('describes a step, with what students kept getting wrong', async () => {
      const agent = await loginAs(app, teacher.email);
      const { body } = await agent
        .get(`/api/steps/${codeStep.id}/analytics`)
        .expect(200);
      expect(body).toMatchObject({
        previousStepId: readStep.id,
        nextStepId: null,
        errors: [{ reason: 'Grading timed out', attempts: 1, students: 1 }],
        feedback: [
          { text: 'handles spaces', students: 2, attempts: 2, unresolved: 1 },
        ],
      });
      await agent.get(`/api/steps/${draftStep.id}/analytics`).expect(404);
      await agent.get('/api/steps/999999/analytics').expect(404);
    });

    it('describes a course by its published assignments', async () => {
      const agent = await loginAs(app, teacher.email);
      const { body } = await agent
        .get(`/api/courses/${course.id}/analytics`)
        .expect(200);
      expect(body).toMatchObject({
        courseTitle: 'Labs',
        studentCount: 2,
        totalAttempts: 4,
        assignments: [{ title: 'Lab 1', finishedCount: 1 }],
        // Ben isn't finished, and nothing is due
        students: [{ percent: 100 }, { percent: null }],
      });
    });

    it('pages the timeline', async () => {
      const agent = await loginAs(app, teacher.email);
      const { body } = await agent
        .get(`/api/assignments/${assignmentId}/analytics/timeline`)
        .query({ page: 1, pageSize: 1 })
        .expect(200);
      expect(body).toMatchObject({ page: 1, total: 2, totalPages: 2 });
      expect(body.items).toHaveLength(1);
      expect(body.items[0].events).toHaveLength(3);
    });

    it('exports a row per student', async () => {
      const agent = await loginAs(app, teacher.email);
      const res = await agent
        .get(`/api/assignments/${assignmentId}/analytics/export`)
        .expect(200);
      expect(res.headers['content-disposition']).toMatch(
        /filename="Lab 1 analytics \d{4}-\d\d-\d\d\.csv"/,
      );
      const lines = res.text.trim().split('\r\n');
      expect(lines).toHaveLength(3);
      expect(lines[0]).toContain('Step 2 Code: attempts');
      expect(lines[1]).toContain(`Adams,Ann,${ann.email},FINISHED,100,2`);
    });

    it('refuses an unknown time zone', async () => {
      const agent = await loginAs(app, teacher.email);
      await agent
        .get(`/api/assignments/${assignmentId}/analytics`)
        .query({ timeZone: 'Mars/Olympus' })
        .expect(400);
    });

    it("is only for the course's teacher", async () => {
      const urls = [
        `/api/courses/${course.id}/analytics`,
        `/api/assignments/${assignmentId}/analytics`,
        `/api/assignments/${assignmentId}/analytics/timeline`,
        `/api/assignments/${assignmentId}/analytics/export`,
        `/api/steps/${codeStep.id}/analytics`,
      ];
      for (const url of urls) {
        await anonymous(app).get(url).expect(401);
      }
      for (const [user, status] of [
        [otherTeacher, 404],
        [ta, 403],
        [ann, 403],
      ] as const) {
        const agent = await loginAs(app, user.email);
        for (const url of urls) await agent.get(url).expect(status);
      }
    });
  });
});
