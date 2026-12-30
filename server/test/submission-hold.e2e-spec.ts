import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { EntityManager } from '@mikro-orm/postgresql';
import { createTestApp, TestApp } from './helpers/app';
import { Agent, csrf, loginAs } from './helpers/auth';
import {
  enroll,
  type LookupTypes,
  passGraderCheck,
  seedAssignment,
  seedCourse,
  seedLookupTypes,
  seedStep,
  seedUser,
} from './helpers/factories';
import { CourseMembershipRole } from '../src/courses/enums/course-membership-role.enum';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { Notification } from '../src/notifications/entities/notification.entity';
import type { StepProgressEntryDto } from '../src/steps/dto/step-progression-response.dto';
import { StepProgressionModeEnum } from '../src/steps/enums/stepProgressionMode.enum';
import { Step } from '../src/steps/entities/step.entity';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { Submission } from '../src/submissions/entities/submission.entity';
import { GradingStatusEnum } from '../src/submissions/enums/gradingStatus.enum';
import { GradingQueueService } from '../src/submissions/grading-queue.service';
import { User } from '../src/users/entities/user.entity';
import { Role } from '../src/users/enums/role.enum';

describe('Submissions to a grader that has not passed the grader check (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let em: EntityManager;
  let types: LookupTypes;
  let teacher: Agent;
  let ta: Agent;
  let student: Agent;
  let student2: Agent;
  let teacherUser: User;
  let taUser: User;
  let assignmentId: number;
  /** One attempt, so using it would finish the step and open the next one. */
  let unchecked: Step;
  let next: Step;
  let heldId: number;
  let held2Id: number;

  const send = async (agent: Agent, step: Step, status = 201) => {
    const res = await agent
      .post('/api/submissions')
      .set('X-CSRF-Token', await csrf(agent))
      .field('step_id', step.id)
      .field('content', 'an answer')
      .expect(status);
    return res.body as { id: number };
  };
  const regrade = async (id: number, status: number) =>
    teacher
      .post(`/api/submissions/${id}/regrade`)
      .set('X-CSRF-Token', await csrf(teacher))
      .expect(status);
  const progress = async (agent: Agent) => {
    const res = await agent
      .get(`/api/steps/progress/${assignmentId}`)
      .expect(200);
    return (res.body as { steps: StepProgressEntryDto[] }).steps;
  };
  const status = async (id: number) =>
    (await teacher.get(`/api/submissions/${id}/status`).expect(200)).body as {
      isOnHold: boolean;
      status: GradingStatusEnum;
      queuePosition: number | null;
    };
  const waitingNotices = async (user: User) =>
    em
      .fork()
      .count(Notification, { user: user.id, title: { $like: '%waiting on%' } });

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    em = app.get(EntityManager).fork();
    types = await seedLookupTypes(em);
    teacherUser = await seedUser(em, Role.TEACHER);
    taUser = await seedUser(em, Role.STUDENT, 'ta');
    const studentUser = await seedUser(em, Role.STUDENT);
    const student2User = await seedUser(em, Role.STUDENT, 'student2');
    const course = await seedCourse(em, teacherUser);
    await enroll(em, course, taUser, CourseMembershipRole.TEACHING_ASSISTANT);
    await enroll(em, course, studentUser);
    await enroll(em, course, student2User);
    const assignment = await seedAssignment(em, course, {
      stepProgressionMode: StepProgressionModeEnum.SEQUENTIAL,
    });
    assignmentId = assignment.id;
    const autograded = {
      gradingType: types.grading[GradingTypeEnum.AUTOGRADE],
      submissionType: types.submission[SubmissionTypeEnum.PlainText],
    };
    unchecked = await seedStep(em, assignment, autograded, {
      gradingFileName: 'grader.zip',
      graderCheck: null,
      max_attempts: 1,
    });
    next = await seedStep(em, assignment, autograded, {
      order: 2,
      gradingFileName: 'grader.zip',
    });
    teacher = await loginAs(app, teacherUser.email);
    ta = await loginAs(app, taUser.email);
    student = await loginAs(app, studentUser.email);
    student2 = await loginAs(app, student2User.email);
  });

  afterAll(async () => {
    await app.get(GradingQueueService).queue.obliterate({ force: true });
    await ctx.close();
  });

  it('keeps the submission without using the attempt or opening the next step', async () => {
    heldId = (await send(student, unchecked)).id;
    const [first, second] = await progress(student);
    expect(first).toMatchObject({ attemptsMade: 0, isComplete: false });
    expect(first.attempts).toMatchObject([
      { isOnHold: true, gradingStatus: 'QUEUED', grade: null },
    ]);
    expect(second.isUnlocked).toBe(false);
    // It is still waiting, so there is nothing to submit again
    await send(student, unchecked, 409);
  });

  it('tells the teacher once, and nobody else', async () => {
    held2Id = (await send(student2, unchecked)).id;
    expect(await waitingNotices(teacherUser)).toBe(1);
    expect(await waitingNotices(taUser)).toBe(0);
  });

  it('is not in line ahead of submissions that can be graded', async () => {
    expect(await status(heldId)).toMatchObject({
      isOnHold: true,
      status: GradingStatusEnum.QUEUED,
      queuePosition: null,
    });
    const { id } = await send(teacher, next);
    expect(await status(id)).toMatchObject({
      isOnHold: false,
      queuePosition: 1,
    });
    const health = await teacher.get('/api/grading-runs/health').expect(200);
    expect(health.body.queued).toBe(1);
  });

  it('shows staff that it is on hold', async () => {
    const live = await ta
      .get(`/api/assignments/${assignmentId}/live-grading`)
      .expect(200);
    expect(live.body.submissions).toMatchObject([
      { submissionId: heldId, isOnHold: true, queuePosition: null },
      { submissionId: held2Id, isOnHold: true, queuePosition: null },
    ]);
  });

  it('can be graded by hand, which counts the attempt', async () => {
    await teacher
      .patch(`/api/submissions/${heldId}`)
      .set('X-CSRF-Token', await csrf(teacher))
      .send({ grade: 7 })
      .expect(200);
    const [first, second] = await progress(student);
    expect(first).toMatchObject({ attemptsMade: 1, isComplete: true });
    expect(first.attempts).toMatchObject([{ isOnHold: false, grade: 7 }]);
    expect(second.isUnlocked).toBe(true);
    const jobs = await app
      .get(GradingQueueService)
      .queue.getJobs(['waiting', 'delayed']);
    expect(jobs.map((job) => job.data.submissionId)).not.toContain(heldId);
  });

  it('keeps old grades until the grader passes, then re-runs them', async () => {
    const refused = await regrade(heldId, 409);
    expect(refused.body.message).toMatch(/grader check/);
    const bulk = await teacher
      .post('/api/grading-runs/rerun-latest')
      .set('X-CSRF-Token', await csrf(teacher))
      .send({ stepId: unchecked.id })
      .expect(201);
    expect(bulk.body.requeued).toBe(0);
    const kept = await em.fork().findOneOrFail(Submission, { id: heldId });
    expect(kept).toMatchObject({ grade: 7, status: GradingStatusEnum.GRADED });

    await passGraderCheck(em.fork(), unchecked.id);
    await regrade(heldId, 201);
    expect(await status(heldId)).toMatchObject({ isOnHold: false });
  });
});
