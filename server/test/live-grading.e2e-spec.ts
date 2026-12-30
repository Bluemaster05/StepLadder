import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { EntityManager } from '@mikro-orm/postgresql';
import { createTestApp, TestApp } from './helpers/app';
import { Agent, csrf, loginAs } from './helpers/auth';
import {
  enroll,
  seedAssignment,
  seedCourse,
  seedLookupTypes,
  seedStep,
  seedUser,
} from './helpers/factories';
import { User } from '../src/users/entities/user.entity';
import { Role } from '../src/users/enums/role.enum';
import { Step } from '../src/steps/entities/step.entity';
import { Submission } from '../src/submissions/entities/submission.entity';
import { CourseMembershipRole } from '../src/courses/enums/course-membership-role.enum';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { GradingStatusEnum } from '../src/submissions/enums/gradingStatus.enum';
import { GradingQueueService } from '../src/submissions/grading-queue.service';
import { GradingWorker } from '../src/submissions/grading-worker.service';
import { StepCompletionService } from '../src/submissions/step-completion.service';
import { GradingRun } from '../src/grading-runs/entities/grading-run.entity';
import { GraderImageBuilder } from '../src/grader-images/graderImageBuilder';
import { EventNotificationsService } from '../src/notifications/event-notifications.service';
import { NotificationsService } from '../src/notifications/notifications.service';
import { SimilarityQueueService } from '../src/similarity/similarity-queue.service';
import type { LiveGradingDto } from '../src/grading-runs/dto/live-grading.dto';

const MINUTE = 60_000;

describe('Live grading and staff overrides (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let em: EntityManager;
  let teacher: Agent;
  let otherTeacher: Agent;
  let ta: Agent;
  let student: Agent;
  let student2: Agent;
  let studentUser: User;
  let student2User: User;
  let assignmentId: number;
  let step: Step;

  const live = async (agent = teacher) =>
    (
      await agent
        .get(`/api/assignments/${assignmentId}/live-grading`)
        .expect(200)
    ).body as LiveGradingDto;

  const submit = async (agent: Agent, status = 201) => {
    const res = await agent
      .post('/api/submissions')
      .set('X-CSRF-Token', await csrf(agent))
      .field('step_id', step.id)
      .field('content', 'an answer')
      .expect(status);
    return res.body as { id: number };
  };

  const startGrading = async (agent: Agent, id: number, status: number) =>
    agent
      .post(`/api/submissions/${id}/start-grading`)
      .set('X-CSRF-Token', await csrf(agent))
      .expect(status);

  const resetCooldown = async (agent: Agent, userId: number, status: number) =>
    agent
      .delete(`/api/steps/${step.id}/students/${userId}/cooldown`)
      .set('X-CSRF-Token', await csrf(agent))
      .expect(status);

  const gradeByHand = async (id: number, grade: number) =>
    teacher
      .patch(`/api/submissions/${id}`)
      .set('X-CSRF-Token', await csrf(teacher))
      .send({ grade })
      .expect(200);

  const jobs = () => app.get(GradingQueueService).queue;
  const jobIds = async (state: 'delayed' | 'waiting') =>
    (await jobs().getJobs([state])).map((job) => job.data.submissionId);

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    em = app.get(EntityManager).fork();
    const types = await seedLookupTypes(em);
    const teacherUser = await seedUser(em, Role.TEACHER);
    const otherUser = await seedUser(em, Role.TEACHER, 'other-teacher');
    const taUser = await seedUser(em, Role.STUDENT, 'ta');
    studentUser = await seedUser(em, Role.STUDENT);
    student2User = await seedUser(em, Role.STUDENT, 'student2');

    const course = await seedCourse(em, teacherUser);
    await enroll(em, course, taUser, CourseMembershipRole.TEACHING_ASSISTANT);
    await enroll(em, course, studentUser);
    await enroll(em, course, student2User);
    const assignment = await seedAssignment(em, course);
    assignmentId = assignment.id;
    step = await seedStep(
      em,
      assignment,
      {
        gradingType: types.grading[GradingTypeEnum.AUTOGRADE],
        submissionType: types.submission[SubmissionTypeEnum.PlainText],
      },
      { gradingFileName: 'grader.zip', max_attempts: 3 },
    );
    step.gradingDelayMinutes = 10;
    step.resubmitCooldownMinutes = 30;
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

  it('is for the staff of the course', async () => {
    const url = `/api/assignments/${assignmentId}/live-grading`;
    await student.get(url).expect(403);
    await otherTeacher.get(url).expect(403);
    await ta.get(url).expect(200);
    await teacher.get('/api/assignments/99999/live-grading').expect(404);
  });

  it('does not hold back teachers and TAs, or list what they try', async () => {
    for (const agent of [teacher, ta]) {
      const { id } = await submit(agent);
      expect(await jobIds('waiting')).toContain(id);
      await em.nativeUpdate(
        Submission,
        { id },
        { status: GradingStatusEnum.GRADED, grade: 1 },
      );
      await submit(agent);
      const progress = await agent
        .get(`/api/steps/progress/${assignmentId}`)
        .expect(200);
      expect(progress.body.steps[0].cooldownEndsAt).toBeNull();
    }
    expect(await live()).toMatchObject({ submissions: [], cooldowns: [] });
  });

  it('lets staff start a delayed submission, once', async () => {
    const { id } = await submit(student);
    const before = await live();
    expect(before.submissions).toMatchObject([
      {
        submissionId: id,
        studentId: studentUser.id,
        stepOrder: 1,
        status: 'QUEUED',
        queuePosition: null,
      },
    ]);
    const [{ queuedAt, runId }] = before.submissions;
    expect(new Date(queuedAt ?? 0).getTime()).toBeGreaterThan(
      Date.now() + 9 * MINUTE,
    );
    expect(runId).not.toBeNull();
    expect(await jobIds('delayed')).toContain(id);

    await startGrading(student, id, 403);
    await startGrading(otherTeacher, id, 403);
    await startGrading(ta, id, 204);

    expect(await jobIds('delayed')).not.toContain(id);
    expect(await jobIds('waiting')).toContain(id);
    const [after] = (await live()).submissions;
    expect(new Date(after.queuedAt ?? 0).getTime()).toBeLessThanOrEqual(
      Date.now(),
    );
    expect(after.queuePosition).not.toBeNull();
    await startGrading(teacher, id, 409);
  });

  it('queues a delayed submission again when its job was lost', async () => {
    const { id } = await submit(student2);
    const delayed = await jobs().getDelayed();
    await delayed.find((job) => job.data.submissionId === id)?.remove();

    await startGrading(teacher, id, 204);
    expect(await jobIds('waiting')).toContain(id);
  });

  it('shows finished work for five minutes', async () => {
    const [{ submissionId }] = (await live()).submissions;
    const finishedAgo = (minutes: number) =>
      em.nativeUpdate(
        Submission,
        { id: submissionId },
        {
          status: GradingStatusEnum.GRADED,
          grade: 8,
          gradingFinishedAt: new Date(Date.now() - minutes * MINUTE),
        },
      );
    const ids = async () =>
      (await live()).submissions.map((s) => s.submissionId);

    await finishedAgo(4);
    expect(await ids()).toContain(submissionId);
    await finishedAgo(6);
    expect(await ids()).not.toContain(submissionId);
  });

  it('lets staff reset a cooldown, for the attempt it was about', async () => {
    const waiting = async () =>
      (await live()).cooldowns.map((c) => c.studentId);
    const endsAt = async () =>
      (await student.get(`/api/steps/progress/${assignmentId}`).expect(200))
        .body.steps[0].cooldownEndsAt as string | null;

    expect(await waiting()).toEqual([studentUser.id, student2User.id]);
    expect(await endsAt()).not.toBeNull();
    await submit(student, 409);

    await resetCooldown(student, studentUser.id, 403);
    await resetCooldown(otherTeacher, studentUser.id, 403);
    await resetCooldown(ta, studentUser.id, 204);

    expect(await waiting()).toEqual([student2User.id]);
    expect(await endsAt()).toBeNull();
    const { id } = await submit(student);
    // The next attempt has a cooldown of its own
    expect(await waiting()).toContain(studentUser.id);
    expect(await endsAt()).not.toBeNull();
    await gradeByHand(id, 4);
    await submit(student, 409);
  });

  it('leaves out students with no attempts left', async () => {
    await resetCooldown(teacher, studentUser.id, 204);
    await submit(student);
    const { cooldowns } = await live();
    expect(cooldowns.map((c) => c.studentId)).toEqual([student2User.id]);
  });

  describe('a grade given by hand', () => {
    const worker = () =>
      new GradingWorker(
        app.get(EntityManager).fork(),
        app.get(StepCompletionService, { strict: false }),
        app.get(GradingQueueService),
        {} as GraderImageBuilder,
        app.get(NotificationsService, { strict: false }),
        app.get(SimilarityQueueService, { strict: false }),
        app.get(EventNotificationsService, { strict: false }),
      );
    const saved = (id: number) =>
      em.fork().findOneOrFail(Submission, id, { populate: ['gradedBy'] });

    it('takes a delayed submission out of the queue', async () => {
      const [{ submissionId }] = (await live()).submissions.filter(
        (s) => s.studentId === student2User.id,
      );
      await gradeByHand(submissionId, 3);
      await resetCooldown(teacher, student2User.id, 204);
      const { id } = await submit(student2);
      expect(await jobIds('delayed')).toContain(id);

      await gradeByHand(id, 6);

      expect(await jobIds('delayed')).not.toContain(id);
      expect(await em.fork().count(GradingRun, { submission: id })).toBe(0);
      const graded = await saved(id);
      expect(graded).toMatchObject({
        status: GradingStatusEnum.GRADED,
        grade: 6,
      });
      expect(graded.gradedBy).not.toBeNull();
      const [done] = (await live()).submissions.filter(
        (s) => s.submissionId === id,
      );
      expect(done).toMatchObject({ status: 'GRADED', grade: 6 });
    });

    it('is not replaced by a run that was already going', async () => {
      await resetCooldown(teacher, student2User.id, 204);
      const { id } = await submit(student2);
      const workerEm = app.get(EntityManager).fork();
      const run = await workerEm.findOneOrFail(GradingRun, { submission: id });
      run.status = GradingStatusEnum.RUNNING;
      run.startedAt = new Date();
      await workerEm.flush();
      await workerEm.nativeUpdate(
        Submission,
        { id },
        { status: GradingStatusEnum.RUNNING, gradingStartedAt: run.startedAt },
      );

      await gradeByHand(id, 7);
      await worker().applyGrade(id, 2, 'auto', workerEm, { run, outcome: {} });

      expect(await saved(id)).toMatchObject({ grade: 7 });
      // What the grader found is kept with its run
      expect(await em.fork().findOneOrFail(GradingRun, run.id)).toMatchObject({
        status: GradingStatusEnum.GRADED,
        finalScore: 2,
      });

      await worker().applyError(id, 'crashed', workerEm, { run });
      expect(await saved(id)).toMatchObject({
        grade: 7,
        status: GradingStatusEnum.GRADED,
      });
    });
  });
});
