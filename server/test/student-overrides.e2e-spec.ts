import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { EntityManager } from '@mikro-orm/core';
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
import { User } from '../src/users/entities/user.entity';
import { Role } from '../src/users/enums/role.enum';
import { Course } from '../src/courses/entities/course.entity';
import { GradingType } from '../src/grading-type/entities/grading-type.entity';
import { SubmissionType } from '../src/submission-type/entities/submission-type.entity';
import { Step } from '../src/steps/entities/step.entity';
import { Submission } from '../src/submissions/entities/submission.entity';
import { CourseMembershipRole } from '../src/courses/enums/course-membership-role.enum';
import { StepProgressionModeEnum } from '../src/steps/enums/stepProgressionMode.enum';
import { StepCompletionCriterionEnum } from '../src/steps/enums/stepCompletionCriterion.enum';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { GradingStatusEnum } from '../src/submissions/enums/gradingStatus.enum';
import { SendDueRemindersJob } from '../src/notifications/jobs/sendDueReminders.job';
import { MailService } from '../src/mail/mail.service';
import type { EmailMessage } from '../src/mail/emailMessage';

interface AttemptOverride {
  extraAttempts: number;
  baseMaxAttempts: number | null;
  effectiveMaxAttempts: number | null;
  overriddenBy: { id: number } | null;
}

interface DueDateOverride {
  dueDate: string;
  originalDueDate: string | null;
  overriddenBy: { id: number } | null;
}

interface StaffView {
  dueDate: string | null;
  dueDateOverride: DueDateOverride | null;
  steps: {
    id: number;
    attempts: number;
    max_attempts: number | null;
    isComplete: boolean;
    isUnlocked: boolean;
    attemptOverride: AttemptOverride | null;
  }[];
}

interface StudentView {
  dueDateOverride: DueDateOverride | null;
  steps: {
    stepId: number;
    attemptsMade: number;
    isComplete: boolean;
    isUnlocked: boolean;
    attemptOverride: AttemptOverride | null;
  }[];
}

describe('Per-student attempt and due-date overrides (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let em: EntityManager;
  let teacher: Agent;
  let otherTeacher: Agent;
  let ta: Agent;
  let student: Agent;
  let student2: Agent;
  let teacherUser: User;
  let studentUser: User;
  let student2User: User;
  let courseId: number;
  let assignmentId: number;
  let baseDueDate: Date;
  let limitedStep: Step;
  let unlimitedStep: Step;

  const setAttempt = async (
    agent: Agent,
    stepId: number,
    userId: number,
    body: object,
    status = 204,
  ) =>
    agent
      .put(`/api/steps/${stepId}/students/${userId}/attempt-override`)
      .set('X-CSRF-Token', await csrf(agent))
      .send(body)
      .expect(status);

  const clearAttempt = async (
    agent: Agent,
    stepId: number,
    userId: number,
    status = 204,
  ) =>
    agent
      .delete(`/api/steps/${stepId}/students/${userId}/attempt-override`)
      .set('X-CSRF-Token', await csrf(agent))
      .expect(status);

  const setDueDate = async (
    agent: Agent,
    userId: number,
    body: object,
    status = 204,
  ) =>
    agent
      .put(
        `/api/assignments/${assignmentId}/students/${userId}/due-date-override`,
      )
      .set('X-CSRF-Token', await csrf(agent))
      .send(body)
      .expect(status);

  const clearDueDate = async (agent: Agent, userId: number, status = 204) =>
    agent
      .delete(
        `/api/assignments/${assignmentId}/students/${userId}/due-date-override`,
      )
      .set('X-CSRF-Token', await csrf(agent))
      .expect(status);

  const staffView = async (userId = studentUser.id) =>
    (
      await teacher
        .get(`/api/assignments/${assignmentId}/students/${userId}/steps`)
        .expect(200)
    ).body as StaffView;

  const studentView = async (agent = student) =>
    (await agent.get(`/api/steps/progress/${assignmentId}`).expect(200))
      .body as StudentView;

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    em = ctx.orm.em.fork();
    const types = await seedLookupTypes(em);
    teacherUser = await seedUser(em, Role.TEACHER);
    const otherUser = await seedUser(em, Role.TEACHER, 'other-teacher');
    const taUser = await seedUser(em, Role.STUDENT, 'ta');
    studentUser = await seedUser(em, Role.STUDENT);
    student2User = await seedUser(em, Role.STUDENT, 'student2');

    const course = await seedCourse(em, teacherUser);
    courseId = course.id;
    await enroll(em, course, taUser, CourseMembershipRole.TEACHING_ASSISTANT);
    await enroll(em, course, studentUser);
    await enroll(em, course, student2User);

    baseDueDate = new Date('2026-12-28T23:59:00.000Z');
    const assignment = await seedAssignment(em, course, {
      stepProgressionMode: StepProgressionModeEnum.SEQUENTIAL,
      due_date: baseDueDate,
    });
    assignmentId = assignment.id;

    const checkoff = {
      gradingType: types.grading[GradingTypeEnum.CHECKOFF],
      submissionType: types.submission[SubmissionTypeEnum.PlainText],
    };

    limitedStep = await seedStep(em, assignment, checkoff, {
      order: 1,
      points: 10,
      max_attempts: 2,
      completionCriterion: StepCompletionCriterionEnum.FULL_POINTS,
    });
    unlimitedStep = await seedStep(em, assignment, checkoff, {
      order: 2,
      points: 10,
      max_attempts: null,
      completionCriterion: StepCompletionCriterionEnum.FULL_POINTS,
    });

    // Student 1 has already exhausted both attempts without full points (so step 1 completed by attempts)
    const solution = await seedSolution(em, studentUser, limitedStep, {
      attempts: 2,
      isComplete: true,
    });
    await seedSubmission(em, solution, {
      grade: 5,
      status: GradingStatusEnum.GRADED,
    });
    await seedSubmission(em, solution, {
      grade: 6,
      status: GradingStatusEnum.GRADED,
    });
    await em.flush();

    teacher = await loginAs(app, teacherUser.email);
    otherTeacher = await loginAs(app, otherUser.email);
    ta = await loginAs(app, taUser.email);
    student = await loginAs(app, studentUser.email);
    student2 = await loginAs(app, student2User.email);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('blocks a student at the base attempt limit, then allows submitting after extra attempts are granted', async () => {
    // At base limit (2 of 2): blocked from submitting
    await student
      .post('/api/submissions')
      .set('X-CSRF-Token', await csrf(student))
      .send({ step_id: limitedStep.id, content: 'attempt 3 too early' })
      .expect(409);

    // Grant +1 extra attempt
    await setAttempt(teacher, limitedStep.id, studentUser.id, {
      extraAttempts: 1,
    });

    // Step 1 reopens (no longer complete solely from hitting max_attempts) and reports override
    const staff = await staffView();
    expect(staff.steps[0]).toMatchObject({
      attempts: 2,
      max_attempts: 2,
      isComplete: false,
      attemptOverride: {
        extraAttempts: 1,
        baseMaxAttempts: 2,
        effectiveMaxAttempts: 3,
        overriddenBy: { id: teacherUser.id },
      },
    });
    expect(staff.steps[1].isUnlocked).toBe(false);

    expect((await studentView()).steps[0]).toMatchObject({
      isComplete: false,
      attemptOverride: {
        extraAttempts: 1,
        baseMaxAttempts: 2,
        effectiveMaxAttempts: 3,
      },
    });

    // Grader queue exposes extraAttempts on the row
    const queue = await teacher
      .get('/api/grader-queue')
      .query({ state: 'graded' })
      .expect(200);
    const items = (
      queue.body as {
        items: { stepId: number; extraAttempts: number | null }[];
      }
    ).items;
    expect(items.find((i) => i.stepId === limitedStep.id)?.extraAttempts).toBe(
      1,
    );

    // Student can now submit attempt 3
    await student
      .post('/api/submissions')
      .set('X-CSRF-Token', await csrf(student))
      .send({ step_id: limitedStep.id, content: 'attempt 3 granted' })
      .expect(201);

    // Attempt 4 is blocked at the new effective limit of 3
    await student
      .post('/api/submissions')
      .set('X-CSRF-Token', await csrf(student))
      .send({ step_id: limitedStep.id, content: 'attempt 4 blocked' })
      .expect(409);
  });

  it('can grant extra attempts before a student has started the step', async () => {
    await setAttempt(teacher, limitedStep.id, student2User.id, {
      extraAttempts: 2,
    });

    const staff = await staffView(student2User.id);
    expect(staff.steps[0]).toMatchObject({
      attempts: 0,
      isComplete: false,
      attemptOverride: {
        extraAttempts: 2,
        baseMaxAttempts: 2,
        effectiveMaxAttempts: 4,
      },
    });
    expect(
      (await studentView(student2)).steps[0].attemptOverride,
    ).toMatchObject({
      extraAttempts: 2,
      effectiveMaxAttempts: 4,
    });

    await clearAttempt(teacher, limitedStep.id, student2User.id);
    expect(
      (await staffView(student2User.id)).steps[0].attemptOverride,
    ).toBeNull();
  });

  it("doesn't leak extraAttemptsBy on the student's submission response", async () => {
    const submission = await em.fork().findOneOrFail(Submission, {
      solution: { user: studentUser.id, step: limitedStep.id },
      grade: 5,
    });
    const res = await student
      .get(`/api/submissions/${submission.id}`)
      .expect(200);
    expect(JSON.stringify(res.body)).not.toContain('extraAttemptsBy');
  });

  it('removes an attempt override and re-evaluates completion', async () => {
    // Give student 1 +3 extra (effective 5, 3 used -> incomplete), then clear -> effective 2, 3 used -> complete
    await setAttempt(teacher, limitedStep.id, studentUser.id, {
      extraAttempts: 3,
    });
    expect((await staffView()).steps[0].isComplete).toBe(false);

    await clearAttempt(teacher, limitedStep.id, studentUser.id);
    const staff = await staffView();
    expect(staff.steps[0]).toMatchObject({
      isComplete: true,
      attemptOverride: null,
    });
    expect(staff.steps[1].isUnlocked).toBe(true);
  });

  it('sets, updates, surfaces, and clears a due-date extension across views', async () => {
    const extendedIso = '2027-01-03T23:59:00.000Z';
    const updatedIso = '2027-01-05T23:59:00.000Z';

    await setDueDate(teacher, studentUser.id, { dueDate: extendedIso });
    await setDueDate(teacher, studentUser.id, { dueDate: updatedIso });

    // Staff step breakdown view
    const staff = await staffView();
    expect(staff.dueDate).toBe(baseDueDate.toISOString());
    expect(staff.dueDateOverride).toMatchObject({
      dueDate: updatedIso,
      originalDueDate: baseDueDate.toISOString(),
      overriddenBy: { id: teacherUser.id },
    });

    // Student step progress view
    expect((await studentView()).dueDateOverride).toMatchObject({
      dueDate: updatedIso,
      originalDueDate: baseDueDate.toISOString(),
    });

    // Student breakdown, teacher student-grades, and student my-progress
    const breakdown = await teacher
      .get(`/api/assignments/${assignmentId}/students`)
      .expect(200);
    const row = (
      breakdown.body as {
        student: { id: number };
        dueDateOverride: DueDateOverride | null;
      }[]
    ).find((r) => r.student.id === studentUser.id);
    expect(row?.dueDateOverride?.dueDate).toBe(updatedIso);

    const courseProgress = await teacher
      .get(`/api/assignments/students/${studentUser.id}/progress`)
      .query({ courseId })
      .expect(200);
    const cpItem = (
      courseProgress.body as {
        items: {
          assignmentId: number;
          dueDate: string | null;
          dueDateOverride: DueDateOverride | null;
        }[];
      }
    ).items[0];
    expect(cpItem.dueDate).toBe(baseDueDate.toISOString());
    expect(cpItem.dueDateOverride?.dueDate).toBe(updatedIso);

    const myProgress = await student
      .get('/api/assignments/progress')
      .expect(200);
    const myItem = (
      myProgress.body as {
        items: {
          assignmentId: number;
          dueDateOverride: DueDateOverride | null;
        }[];
      }
    ).items.find((i) => i.assignmentId === assignmentId);
    expect(myItem?.dueDateOverride?.dueDate).toBe(updatedIso);

    // Student 2 is unaffected
    expect((await studentView(student2)).dueDateOverride).toBeNull();

    // Clear the extension
    await clearDueDate(teacher, studentUser.id);
    expect((await staffView()).dueDateOverride).toBeNull();
    expect((await studentView()).dueDateOverride).toBeNull();
  });

  it('lets a student with an extension submit after the class due date, until it is closed', async () => {
    const fork = ctx.orm.em.fork();
    const past = await seedAssignment(
      fork,
      await fork.findOneOrFail(Course, courseId),
      { title: 'Past due', due_date: new Date(Date.now() - 60_000) },
    );
    const submissionType = await fork.findOneOrFail(SubmissionType, {
      type: SubmissionTypeEnum.PlainText,
    });
    const work = await seedStep(fork, past, {
      submissionType,
      gradingType: await fork.findOneOrFail(GradingType, {
        type: GradingTypeEnum.CHECKOFF,
      }),
    });
    const reading = await seedStep(fork, past, {
      submissionType,
      gradingType: await fork.findOneOrFail(GradingType, {
        type: GradingTypeEnum.NONE,
      }),
    });
    await teacher
      .put(
        `/api/assignments/${past.id}/students/${studentUser.id}/due-date-override`,
      )
      .set('X-CSRF-Token', await csrf(teacher))
      .send({ dueDate: new Date(Date.now() + 3_600_000).toISOString() })
      .expect(204);

    const accepts = async (agent: Agent) => {
      const one = await agent.get(`/api/assignments/${past.id}`).expect(200);
      const list = await agent
        .get(`/api/assignments?courseId=${courseId}`)
        .expect(200);
      const listed = (
        list.body as { id: number; acceptsSubmissions: boolean }[]
      ).find((a) => a.id === past.id);
      expect(one.body).not.toHaveProperty('ownDueDate');
      const body = one.body as { acceptsSubmissions: boolean };
      expect(listed?.acceptsSubmissions).toBe(body.acceptsSubmissions);
      return body.acceptsSubmissions;
    };
    const submit = async (agent: Agent, status: number) =>
      agent
        .post('/api/submissions')
        .set('X-CSRF-Token', await csrf(agent))
        .field('step_id', work.id)
        .field('content', 'late work')
        .expect(status);
    const complete = async (agent: Agent, status: number) =>
      agent
        .post(`/api/steps/${reading.id}/complete`)
        .set('X-CSRF-Token', await csrf(agent))
        .expect(status);

    expect(await accepts(student)).toBe(true);
    expect(await accepts(student2)).toBe(false);
    await submit(student2, 409);
    await complete(student2, 409);
    await submit(student, 201);
    await complete(student, 201);

    await teacher
      .patch(`/api/assignments/${past.id}`)
      .set('X-CSRF-Token', await csrf(teacher))
      .send({ isClosed: true })
      .expect(200);
    expect(await accepts(student)).toBe(false);
    await submit(student, 409);
  });

  it('respects due-date extensions in SendDueRemindersJob', async () => {
    const extendedIso = '2027-01-05T23:59:00.000Z';
    await setDueDate(teacher, studentUser.id, { dueDate: extendedIso });

    const job = app.get(SendDueRemindersJob);
    const mail = app.get(MailService);
    const sent: EmailMessage[] = [];
    const spy = vi.spyOn(mail, 'sendMany').mockImplementation((messages) => {
      sent.push(...messages);
      return Promise.resolve(messages.length);
    });

    try {
      // 12 hours before the class due date: student 2 gets reminded, student 1 (extended) does NOT
      await job.run(em.fork(), new Date('2026-12-28T12:00:00.000Z'));
      expect(sent.map((m) => m.to)).toContain(student2User.email);
      expect(sent.map((m) => m.to)).not.toContain(studentUser.email);

      sent.length = 0;

      // 12 hours before student 1's extended due date: student 1 gets reminded with extended dueAt
      await job.run(em.fork(), new Date('2027-01-05T12:00:00.000Z'));
      expect(sent).toHaveLength(1);
      expect(sent[0].to).toBe(studentUser.email);
      expect((sent[0].data as { dueAt: string }).dueAt).toBe(extendedIso);
    } finally {
      spy.mockRestore();
      await clearDueDate(teacher, studentUser.id);
    }
  });

  it('validates inputs and enrollment', async () => {
    // Unlimited step rejects extra attempts
    await setAttempt(
      teacher,
      unlimitedStep.id,
      studentUser.id,
      { extraAttempts: 2 },
      400,
    );
    // Non-positive / non-integer extraAttempts
    await setAttempt(
      teacher,
      limitedStep.id,
      studentUser.id,
      { extraAttempts: 0 },
      400,
    );
    await setAttempt(
      teacher,
      limitedStep.id,
      studentUser.id,
      { extraAttempts: -1 },
      400,
    );
    await setAttempt(
      teacher,
      limitedStep.id,
      studentUser.id,
      { extraAttempts: 1.5 },
      400,
    );
    // Invalid date
    await setDueDate(teacher, studentUser.id, { dueDate: 'not-a-date' }, 400);
    // Non-enrolled user (teacher is not a student)
    await setAttempt(
      teacher,
      limitedStep.id,
      teacherUser.id,
      { extraAttempts: 1 },
      404,
    );
    await setDueDate(
      teacher,
      teacherUser.id,
      { dueDate: '2027-01-05T23:59:00.000Z' },
      404,
    );
  });

  it('is only for the teacher of the course', async () => {
    for (const agent of [ta, student, otherTeacher]) {
      await setAttempt(
        agent,
        limitedStep.id,
        studentUser.id,
        { extraAttempts: 1 },
        403,
      );
      await clearAttempt(agent, limitedStep.id, studentUser.id, 403);
      await setDueDate(
        agent,
        studentUser.id,
        { dueDate: '2027-01-05T23:59:00.000Z' },
        403,
      );
      await clearDueDate(agent, studentUser.id, 403);
    }
  });
});
