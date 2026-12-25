import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { createTestApp, TestApp } from './helpers/app';
import { Agent, csrf, loginAs } from './helpers/auth';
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
import { BeforeOpenEnum } from '../src/assignments/enums/beforeOpen.enum';
import { Assignment } from '../src/assignments/entities/assignment.entity';
import {
  AssignmentAttachment,
  AttachmentKindEnum,
} from '../src/assignments/entities/assignment-attachment.entity';
import { StepActivity } from '../src/analytics/entities/step-activity.entity';
import { CourseMembershipRole } from '../src/courses/enums/course-membership-role.enum';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { SendDueRemindersJob } from '../src/notifications/jobs/sendDueReminders.job';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { Role } from '../src/users/enums/role.enum';

const HOUR_MS = 60 * 60 * 1000;
const fromNow = (hours: number) => new Date(Date.now() + hours * HOUR_MS);

interface Seeded {
  id: number;
  stepId: number;
  submissionId: number;
  assignmentAttachmentId: number;
  stepAttachmentId: number;
}

describe('Assignment open dates (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let teacher: Agent;
  let ta: Agent;
  let student: Agent;
  let courseId: number;
  /** Not open yet, and hidden until then */
  let hidden: Seeded;
  /** Not open yet, and listed without its steps */
  let stepless: Seeded;
  let opened: Seeded;

  const ids = (body: unknown) => (body as { id: number }[]).map((a) => a.id);

  const send = async (
    agent: Agent,
    method: 'post' | 'patch',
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
    const types = await seedLookupTypes(em);
    const teacherUser = await seedUser(em, Role.TEACHER);
    const taUser = await seedUser(em, Role.STUDENT, 'ta');
    const studentUser = await seedUser(em, Role.STUDENT);
    const course = await seedCourse(em, teacherUser);
    courseId = course.id;
    await enroll(em, course, taUser, CourseMembershipRole.TEACHING_ASSISTANT);
    await enroll(em, course, studentUser);

    const seed = async (
      title: string,
      openDate: Date,
      beforeOpen: BeforeOpenEnum,
    ): Promise<Seeded> => {
      const assignment = await seedAssignment(em, course, {
        title,
        open_date: openDate,
        beforeOpen,
        due_date: fromNow(20),
      });
      const step = await seedStep(em, assignment, {
        gradingType: types.grading[GradingTypeEnum.CHECKOFF],
        submissionType: types.submission[SubmissionTypeEnum.PlainText],
      });
      // Handed in before the teacher moved the open date
      const submission = await seedSubmission(
        em,
        await seedSolution(em, studentUser, step, { attempts: 1 }),
        { grade: 4, feedback_html: `<p>${title} feedback</p>` },
      );
      const link = (name: string, ofStep: boolean) =>
        em.create(AssignmentAttachment, {
          assignment,
          step: ofStep ? step : null,
          kind: AttachmentKindEnum.LINK,
          fileName: name,
          url: 'https://example.com',
          uploadedBy: teacherUser,
        });
      const own = link('own', false);
      const ofStep = link('of step', true);
      await em.flush();
      return {
        id: assignment.id,
        stepId: step.id,
        submissionId: submission.id,
        assignmentAttachmentId: own.id,
        stepAttachmentId: ofStep.id,
      };
    };
    hidden = await seed('Hidden', fromNow(5), BeforeOpenEnum.HIDE_ASSIGNMENT);
    stepless = await seed('Stepless', fromNow(5), BeforeOpenEnum.HIDE_STEPS);
    opened = await seed('Opened', fromNow(-5), BeforeOpenEnum.HIDE_ASSIGNMENT);

    teacher = await loginAs(app, teacherUser.email);
    ta = await loginAs(app, taUser.email);
    student = await loginAs(app, studentUser.email);
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe('what students get before the open date', () => {
    it('lists assignments that only hide their steps, and leaves hidden ones out', async () => {
      const res = await student
        .get(`/api/assignments?courseId=${courseId}`)
        .expect(200);
      expect(ids(res.body).sort()).toEqual([stepless.id, opened.id].sort());
      expect(res.body).toContainEqual(
        expect.objectContaining({
          id: stepless.id,
          isOpen: false,
          acceptsSubmissions: false,
        }),
      );
      expect(res.body).toContainEqual(
        expect.objectContaining({
          id: opened.id,
          isOpen: true,
          acceptsSubmissions: true,
        }),
      );
    });

    it('opens the page of one that only hides its steps, not of a hidden one', async () => {
      await student.get(`/api/assignments/${hidden.id}`).expect(404);
      await student.get(`/api/steps?assignmentId=${hidden.id}`).expect(404);
      await student.get(`/api/steps/progress/${hidden.id}`).expect(404);
      await student
        .get(`/api/assignments/${hidden.id}/attachments`)
        .expect(404);

      await student.get(`/api/assignments/${stepless.id}`).expect(200);
      const steps = await student
        .get(`/api/steps?assignmentId=${stepless.id}`)
        .expect(200);
      expect(steps.body).toEqual([]);
      const progress = await student
        .get(`/api/steps/progress/${stepless.id}`)
        .expect(200);
      expect(progress.body).toMatchObject({
        totalSteps: 0,
        isComplete: false,
        steps: [],
      });
    });

    it("doesn't give away the steps through their own addresses", async () => {
      for (const { stepId, submissionId } of [hidden, stepless]) {
        await student.get(`/api/steps/${stepId}`).expect(404);
        await student.get(`/api/submissions/${submissionId}`).expect(404);
        await send(
          student,
          'post',
          '/api/submissions',
          { step_id: stepId, content: 'early' },
          404,
        );
        await send(student, 'post', `/api/steps/${stepId}/complete`, {}, 404);
      }
      await student.get(`/api/steps/${opened.stepId}`).expect(200);
      await student.get(`/api/submissions/${opened.submissionId}`).expect(200);
    });

    it("gives the assignment's own attachments but not its steps'", async () => {
      const url = `/api/assignments/${stepless.id}/attachments`;
      const early = await student.get(url).expect(200);
      expect(ids(early.body)).toEqual([stepless.assignmentAttachmentId]);
      const missing = await student
        .get(`${url}/${stepless.stepAttachmentId}/file`)
        .expect(404);
      // Hidden, rather than found to be a link
      expect(JSON.stringify(missing.body)).toContain('not found');

      const staff = await ta.get(url).expect(200);
      expect(ids(staff.body)).toHaveLength(2);
    });

    it('shows no step counts, points or feedback in their progress', async () => {
      const res = await student
        .get(`/api/assignments/progress?courseId=${courseId}`)
        .expect(200);
      const { items, latestFeedback } = res.body as {
        items: { assignmentId: number }[];
        latestFeedback: { assignmentId: number };
      };
      expect(items).toHaveLength(2);
      expect(items).toContainEqual(
        expect.objectContaining({
          assignmentId: stepless.id,
          totalSteps: 0,
          totalPoints: 0,
          pointsEarned: 0,
          isStarted: false,
          isComplete: false,
        }),
      );
      expect(items).toContainEqual(
        expect.objectContaining({ assignmentId: opened.id, totalSteps: 1 }),
      );
      expect(latestFeedback.assignmentId).toBe(opened.id);
    });

    it("doesn't record time on a step that isn't open", async () => {
      for (const { stepId } of [stepless, opened]) {
        await send(
          student,
          'post',
          `/api/steps/${stepId}/activity`,
          { seconds: 10 },
          204,
        );
      }
      const seen = await ctx.orm.em.fork().find(StepActivity, {});
      expect(seen.map((row) => row.step.id)).toEqual([opened.stepId]);
    });
  });

  it('shows staff everything before the open date', async () => {
    for (const agent of [teacher, ta]) {
      const list = await agent
        .get(`/api/assignments?courseId=${courseId}`)
        .expect(200);
      expect(ids(list.body)).toHaveLength(3);
      const steps = await agent
        .get(`/api/steps?assignmentId=${hidden.id}`)
        .expect(200);
      expect(ids(steps.body)).toEqual([hidden.stepId]);
      const progress = await agent
        .get(`/api/steps/progress/${hidden.id}`)
        .expect(200);
      expect(progress.body).toMatchObject({ totalSteps: 1 });
    }
  });

  it('exports grades only for assignments that have opened', async () => {
    const res = await teacher
      .get(`/api/courses/${courseId}/grades/export`)
      .expect(200);
    expect(res.text).toContain('Opened');
    expect(res.text).not.toContain('Hidden');
    expect(res.text).not.toContain('Stepless');
  });

  it('sends due date reminders only once an assignment has opened', async () => {
    const job = app.get(SendDueRemindersJob);
    const now = await job.run(ctx.orm.em.fork(), new Date());
    expect(now.assignments).toBe(1);
    const later = await job.run(ctx.orm.em.fork(), fromNow(6));
    expect(later.assignments).toBe(3);
  });

  describe('setting it', () => {
    it('hides the whole assignment unless told otherwise', async () => {
      const openDate = fromNow(48).toISOString();
      const res = await send(
        teacher,
        'post',
        '/api/assignments',
        { title: 'Scheduled', course_id: courseId, open_date: openDate },
        201,
      );
      expect(res.body).toMatchObject({
        open_date: openDate,
        beforeOpen: 'HIDE_ASSIGNMENT',
        isOpen: false,
      });
    });

    it('opens the assignment to students once cleared or passed', async () => {
      const created = await send(
        teacher,
        'post',
        '/api/assignments',
        {
          title: 'Moved',
          course_id: courseId,
          visableToStudents: true,
          open_date: fromNow(48).toISOString(),
        },
        201,
      );
      const url = `/api/assignments/${(created.body as { id: number }).id}`;
      await student.get(url).expect(404);
      await send(teacher, 'patch', url, { beforeOpen: 'HIDE_STEPS' }, 200);
      await student.get(url).expect(200);
      await send(teacher, 'patch', url, { beforeOpen: 'HIDE_ASSIGNMENT' }, 200);
      await student.get(url).expect(404);
      await send(teacher, 'patch', url, { open_date: null }, 200);
      await student.get(url).expect(200);
    });

    it("doesn't publish a draft when its open date passes", async () => {
      const em = ctx.orm.em.fork();
      const draft = await seedAssignment(
        em,
        (await em.findOneOrFail(Assignment, opened.id)).course,
        {
          title: 'Draft',
          visableToStudents: false,
          open_date: fromNow(-1),
          beforeOpen: BeforeOpenEnum.HIDE_STEPS,
        },
      );
      await student.get(`/api/assignments/${draft.id}`).expect(404);
    });

    it('refuses an open date on or after the due date, also when only one changes', async () => {
      const body = {
        title: 'Backwards',
        course_id: courseId,
        open_date: fromNow(10).toISOString(),
        due_date: fromNow(10).toISOString(),
      };
      await send(
        teacher,
        'post',
        '/api/assignments',
        { ...body, due_date: body.open_date },
        400,
      );
      const url = `/api/assignments/${stepless.id}`;
      await send(teacher, 'patch', url, { due_date: fromNow(1) }, 400);
      await send(teacher, 'patch', url, { open_date: fromNow(30) }, 400);
      await send(teacher, 'patch', url, { open_date: 'soon' }, 400);
      await send(teacher, 'patch', url, { beforeOpen: 'HIDE_TITLE' }, 400);
    });
  });
});
