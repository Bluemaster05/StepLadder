import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { createValidationPipe } from '../src/common/validation/validationExceptionFactory';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import cookieParser from 'cookie-parser';
import { MikroORM } from '@mikro-orm/core';
import { User } from '../src/users/entities/user.entity';
import { Role } from '../src/users/enums/role.enum';
import { Course } from '../src/courses/entities/course.entity';
import { Assignment } from '../src/assignments/entities/assignment.entity';
import { GradingType } from '../src/grading-type/entities/grading-type.entity';
import { SubmissionType } from '../src/submission-type/entities/submission-type.entity';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { CourseMembershipRole } from '../src/courses/enums/course-membership-role.enum';
import { Semester } from '../src/courses/enums/semester.enum';
import { GradingQueueService } from '../src/submissions/grading-queue.service';
import argon2 from 'argon2';
import path from 'path';
import { StepProgressionModeEnum } from '../src/steps/enums/stepProgressionMode.enum';
import { Submission } from '../src/submissions/entities/submission.entity';
import { GradingStatusEnum } from '../src/submissions/enums/gradingStatus.enum';

describe('SubmissionsController (e2e)', () => {
  let app: INestApplication<App>;
  let orm: MikroORM;
  let agent: ReturnType<typeof request.agent>;
  let teacherAgent: ReturnType<typeof request.agent>;
  let studentId: number;
  let stepId: number;
  let stepTextId: number;
  let stepNoneId: number;
  let submissionId: number;
  let fileSubmissionId: number;
  let courseId: number;

  const email = `student.e2e.${Date.now()}@test.local`;
  const password = 'e2ePassword123';
  const teacherEmail = `teacher.e2e.${Date.now()}@test.local`;
  const teacherPassword = 'e2ePassword123';

  const getCsrfToken = async (agent: ReturnType<typeof request.agent>) => {
    const csrfRes = await agent.get('/api/auth/csrf-token').expect(200);
    expect(csrfRes.body.token).toEqual(expect.any(String));
    return csrfRes.body.token as string;
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(createValidationPipe());
    app.setGlobalPrefix('api');
    await app.init();

    orm = app.get(MikroORM);
    await orm.schema.refresh();

    const em = orm.em.fork();

    const teacher = em.create(User, {
      email: teacherEmail,
      firstName: 'Test',
      lastName: 'User',
      hashedPassword: await argon2.hash(teacherPassword),
      roles: [Role.TEACHER],
    });

    const course = em.create(Course, {
      title: 'Test Course',
      sequence_number: 1,
      semester: Semester.Fall,
      year: 2024,
      teacher,
    });

    const autogradeType = em.create(GradingType, {
      type: GradingTypeEnum.AUTOGRADE,
    });
    const checkoffType = em.create(GradingType, {
      type: GradingTypeEnum.CHECKOFF,
    });
    const noneType = em.create(GradingType, { type: GradingTypeEnum.NONE });
    const fileSubmissionType = em.create(SubmissionType, {
      type: SubmissionTypeEnum.FileUpload,
    });
    const textSubmissionType = em.create(SubmissionType, {
      type: SubmissionTypeEnum.PlainText,
    });
    em.create(SubmissionType, {
      type: SubmissionTypeEnum.RichText,
    });
    const noneSubmissionType = em.create(SubmissionType, {
      type: SubmissionTypeEnum.None,
    });

    em.persist([
      teacher,
      course,
      autogradeType,
      checkoffType,
      noneType,
      fileSubmissionType,
      textSubmissionType,
      noneSubmissionType,
    ]);
    await em.flush();

    const assignment = em.create(Assignment, {
      title: 'Test Assignment',
      course,
      visableToStudents: true,
      stepProgressionMode: StepProgressionModeEnum.FREE,
    });
    em.persist(assignment);
    await em.flush();
    courseId = course.id;

    // Register and login student
    agent = request.agent(app.getHttpServer());
    const studentRes = await agent
      .post('/api/auth/register')
      .send({ email, password, firstName: 'Test', lastName: 'User' })
      .expect(201);
    studentId = studentRes.body.id;

    await agent.post('/api/auth/login').send({ email, password }).expect(201);

    // Login teacher
    teacherAgent = request.agent(app.getHttpServer());
    await teacherAgent
      .post('/api/auth/login')
      .send({ email: teacherEmail, password: teacherPassword })
      .expect(201);

    // Enroll student in course
    const csrfToken = await getCsrfToken(teacherAgent);
    await teacherAgent
      .post(`/api/courses/${course.id}/member`)
      .set('X-CSRF-Token', csrfToken)
      .send({ userId: studentId, role: CourseMembershipRole.STUDENT })
      .expect(201);

    // Create steps via API
    const fileStepRes = await teacherAgent
      .post('/api/steps')
      .set('X-CSRF-Token', csrfToken)
      .field('assignment_id', assignment.id)
      .field('title', 'File Step')
      .field('points', '100')
      .field('max_attempts', '5')
      .field('order', '1')
      .field('grading_type_id', autogradeType.id)
      .field('submission_type_id', fileSubmissionType.id)
      .attach('file', path.join(__dirname, 'testingZips/basic-grader.zip'))
      .expect(201);
    stepId = fileStepRes.body.id;

    const textStepRes = await teacherAgent
      .post('/api/steps')
      .set('X-CSRF-Token', await getCsrfToken(teacherAgent))
      .field('assignment_id', assignment.id)
      .field('title', 'Text Step')
      .field('points', '50')
      .field('max_attempts', '3')
      .field('order', '2')
      .field('grading_type_id', checkoffType.id)
      .field('submission_type_id', textSubmissionType.id)
      .expect(201);
    stepTextId = textStepRes.body.id;

    const noneStepRes = await teacherAgent
      .post('/api/steps')
      .set('X-CSRF-Token', await getCsrfToken(teacherAgent))
      .field('assignment_id', assignment.id)
      .field('title', 'None Step')
      .field('points', '0')
      .field('max_attempts', '1')
      .field('order', '3')
      .field('grading_type_id', noneType.id)
      .field('submission_type_id', noneSubmissionType.id)
      .expect(201);
    stepNoneId = noneStepRes.body.id;
  });

  afterAll(async () => {
    // No worker runs in tests (it's a separate process), so clear the jobs added here
    // (NODE_ENV=test uses its own Redis prefix, so this never touches a dev queue)
    await app.get(GradingQueueService).queue.obliterate({ force: true });
    await orm.close(true);
    await app.close();
  });

  it('should create a text submission as student (POST /api/submissions)', async () => {
    const csrfToken = await getCsrfToken(agent);
    const res = await agent
      .post('/api/submissions')
      .set('X-CSRF-Token', csrfToken)
      .field('step_id', stepTextId)
      .field('content', 'This is my text submission')
      .expect(201);

    expect(res.body).toHaveProperty('id');
    expect(res.body.content).toBe('This is my text submission');
    expect(res.body.solution.attempts).toBe(1);
    expect(res.body.status).toBe(GradingStatusEnum.AWAITING_REVIEW);
    submissionId = res.body.id;
  });

  it('should reject a second submission while the first is ungraded', async () => {
    await agent
      .post('/api/submissions')
      .set('X-CSRF-Token', await getCsrfToken(agent))
      .field('step_id', stepTextId)
      .field('content', 'blocked while pending')
      .expect(409);
  });

  it('should create a file submission as student (POST /api/submissions)', async () => {
    const csrfToken = await getCsrfToken(agent);
    const res = await agent
      .post('/api/submissions')
      .set('X-CSRF-Token', csrfToken)
      .field('step_id', stepId)
      .attach('file', path.join(__dirname, 'testingZips/submission.zip'))
      .expect(201);

    expect(res.body).toHaveProperty('id');
    expect(res.body.status).toBe(GradingStatusEnum.QUEUED);
    expect(res.body.gradingQueuedAt).toEqual(expect.any(String));
    fileSubmissionId = res.body.id;
  });

  it('should report a queued autograde submission (GET /api/submissions/:id/status)', async () => {
    const res = await agent
      .get(`/api/submissions/${fileSubmissionId}/status`)
      .expect(200);

    expect(res.body).toMatchObject({
      submissionId: fileSubmissionId,
      status: GradingStatusEnum.QUEUED,
      isFinal: false,
      grade: null,
      errorReason: null,
      startedAt: null,
      finishedAt: null,
      gradingDurationMs: null,
      queuePosition: 1,
    });
    expect(res.body.queuedAt).toEqual(expect.any(String));
    expect(res.body.serverTime).toEqual(expect.any(String));
    expect(res.body.sinceSubmissionMs).toBeGreaterThanOrEqual(0);
    expect(res.body.queueWaitMs).toBeGreaterThanOrEqual(0);
  });

  it('should report several statuses at once (GET /api/submissions/status?ids=)', async () => {
    const res = await agent
      .get(
        `/api/submissions/status?ids=${submissionId},${fileSubmissionId},99999`,
      )
      .expect(200);

    expect(res.body).toHaveLength(2);
    const byId = Object.fromEntries(
      res.body.map((s: { submissionId: number; status: string }) => [
        s.submissionId,
        s.status,
      ]),
    );
    expect(byId[submissionId]).toBe(GradingStatusEnum.AWAITING_REVIEW);
    expect(byId[fileSubmissionId]).toBe(GradingStatusEnum.QUEUED);
  });

  it('should reject a malformed status batch (GET /api/submissions/status?ids=abc)', async () => {
    await agent.get('/api/submissions/status?ids=abc').expect(400);
  });

  it("should hide another student's grading status", async () => {
    const otherAgent = request.agent(app.getHttpServer());
    const otherEmail = `other.e2e.${Date.now()}@test.local`;
    const otherRes = await otherAgent
      .post('/api/auth/register')
      .send({
        email: otherEmail,
        password,
        firstName: 'Test',
        lastName: 'User',
      })
      .expect(201);
    await otherAgent
      .post('/api/auth/login')
      .send({ email: otherEmail, password })
      .expect(201);
    await teacherAgent
      .post(`/api/courses/${courseId}/member`)
      .set('X-CSRF-Token', await getCsrfToken(teacherAgent))
      .send({ userId: otherRes.body.id, role: CourseMembershipRole.STUDENT })
      .expect(201);

    await otherAgent
      .get(`/api/submissions/${fileSubmissionId}/status`)
      .expect(404);
    const batch = await otherAgent
      .get(`/api/submissions/status?ids=${fileSubmissionId}`)
      .expect(200);
    expect(batch.body).toEqual([]);
  });

  it('should not allow manual grading while autograding is in progress', async () => {
    await teacherAgent
      .patch(`/api/submissions/${fileSubmissionId}`)
      .set('X-CSRF-Token', await getCsrfToken(teacherAgent))
      .send({ grade: 10, feedback_html: '' })
      .expect(409);
  });

  it('should not re-run grading while the submission is still being graded', async () => {
    await teacherAgent
      .post(`/api/submissions/${fileSubmissionId}/regrade`)
      .set('X-CSRF-Token', await getCsrfToken(teacherAgent))
      .expect(409);
  });

  it('should report a grading failure separately from a zero', async () => {
    // Simulate what the worker records when the grader crashes
    const em = orm.em.fork();
    const submission = await em.findOneOrFail(Submission, fileSubmissionId);
    const startedAt = new Date(Date.now() - 2000);
    em.assign(submission, {
      status: GradingStatusEnum.ERROR,
      gradingError: 'Grader exited with code 1',
      gradingStartedAt: startedAt,
      gradingFinishedAt: new Date(startedAt.getTime() + 1500),
    });
    await em.flush();

    const res = await agent
      .get(`/api/submissions/${fileSubmissionId}/status`)
      .expect(200);
    expect(res.body).toMatchObject({
      status: GradingStatusEnum.ERROR,
      isFinal: true,
      grade: null,
      errorReason: 'Grader exited with code 1',
      gradingDurationMs: 1500,
    });
  });

  it('should prevent a student from re-running grading', async () => {
    await agent
      .post(`/api/submissions/${fileSubmissionId}/regrade`)
      .set('X-CSRF-Token', await getCsrfToken(agent))
      .expect(403);
  });

  it('should let a teacher re-run a failed grading job (POST /api/submissions/:id/regrade)', async () => {
    const res = await teacherAgent
      .post(`/api/submissions/${fileSubmissionId}/regrade`)
      .set('X-CSRF-Token', await getCsrfToken(teacherAgent))
      .expect(201);

    expect(res.body.status).toBe(GradingStatusEnum.QUEUED);
    expect(res.body.gradingError).toBeNull();
    expect(res.body.gradingStartedAt).toBeNull();
    expect(res.body.gradingFinishedAt).toBeNull();
    expect(res.body.solution.attempts).toBe(1);
  });

  it('should prevent a student from checking off their own submission', async () => {
    await agent
      .post(`/api/submissions/checkoff/${submissionId}`)
      .set('X-CSRF-Token', await getCsrfToken(agent))
      .send({ approve: true })
      .expect(403);
  });

  it('should reject submission for a step with grading type NONE (POST /api/submissions)', async () => {
    const csrfToken = await getCsrfToken(agent);

    await agent
      .post('/api/submissions')
      .set('X-CSRF-Token', csrfToken)
      .field('step_id', stepNoneId)
      .field('content', 'should fail')
      .expect(409);
  });

  it('should get a submission by id (GET /api/submissions/:id)', async () => {
    const res = await agent.get(`/api/submissions/${submissionId}`).expect(200);

    expect(res.body.id).toBe(submissionId);
  });

  it('should return 404 for non-existent submission (GET /api/submissions/99999)', async () => {
    await agent.get('/api/submissions/99999').expect(404);
  });

  it('should reject submission when max attempts reached (POST /api/submissions)', async () => {
    // Create a step with max_attempts = 1 via API
    const csrfToken = await getCsrfToken(teacherAgent);
    const em = orm.em.fork();
    const assignment = await em.findOne(Assignment, {
      title: 'Test Assignment',
    });

    const limitedStepRes = await teacherAgent
      .post('/api/steps')
      .set('X-CSRF-Token', csrfToken)
      .field('assignment_id', assignment!.id)
      .field('title', 'Limited Step')
      .field('points', '10')
      .field('max_attempts', '0')
      .field('order', '5')
      .field(
        'grading_type_id',
        (await em.findOne(GradingType, { type: GradingTypeEnum.CHECKOFF }))!.id,
      )
      .field(
        'submission_type_id',
        (await em.findOne(SubmissionType, {
          type: SubmissionTypeEnum.PlainText,
        }))!.id,
      )
      .expect(201);

    const limitedStepId = limitedStepRes.body.id;

    // First should be rejected
    await agent
      .post('/api/submissions')
      .set('X-CSRF-Token', await getCsrfToken(agent))
      .field('step_id', limitedStepId)
      .field('content', 'second attempt')
      .expect(409);

    // An empty max_attempts makes the step unlimited, so the submission goes through
    const unlimitedRes = await teacherAgent
      .patch(`/api/steps/${limitedStepId}`)
      .set('X-CSRF-Token', csrfToken)
      .field('max_attempts', '')
      .expect(200);
    expect(unlimitedRes.body.max_attempts).toBeNull();

    await agent
      .post('/api/submissions')
      .set('X-CSRF-Token', await getCsrfToken(agent))
      .field('step_id', limitedStepId)
      .field('content', 'unlimited attempt')
      .expect(201);
  });

  it('holds back grading and the next attempt when the step says so', async () => {
    const em = orm.em.fork();
    const assignment = await em.findOneOrFail(Assignment, {
      title: 'Test Assignment',
    });
    const autograde = await em.findOneOrFail(GradingType, {
      type: GradingTypeEnum.AUTOGRADE,
    });
    const plainText = await em.findOneOrFail(SubmissionType, {
      type: SubmissionTypeEnum.PlainText,
    });
    const created = await teacherAgent
      .post('/api/steps')
      .set('X-CSRF-Token', await getCsrfToken(teacherAgent))
      .field('assignment_id', assignment.id)
      .field('title', 'Timed Step')
      .field('points', '10')
      .field('order', '6')
      .field('grading_type_id', autograde.id)
      .field('submission_type_id', plainText.id)
      .field('resubmit_cooldown_minutes', '30')
      .field('grading_delay_minutes', '10')
      .attach('file', path.join(__dirname, 'testingZips/basic-grader.zip'))
      .expect(201);
    expect(created.body).toMatchObject({
      resubmitCooldownMinutes: 30,
      gradingDelayMinutes: 10,
    });
    const timedStepId = created.body.id as number;
    // Students see both settings on the step
    const seen = await agent.get(`/api/steps/${timedStepId}`).expect(200);
    expect(seen.body).toMatchObject({
      resubmitCooldownMinutes: 30,
      gradingDelayMinutes: 10,
    });

    const submit = async () =>
      agent
        .post('/api/submissions')
        .set('X-CSRF-Token', await getCsrfToken(agent))
        .field('step_id', timedStepId)
        .field('content', 'an answer');
    const first = await submit();
    expect(first.status).toBe(201);
    const firstId = first.body.id as number;

    const status = await agent
      .get(`/api/submissions/${firstId}/status`)
      .expect(200);
    expect(status.body).toMatchObject({
      status: GradingStatusEnum.QUEUED,
      queueWaitMs: 0,
      // Not in line until the delay is over
      queuePosition: null,
    });
    const heldBackMs =
      new Date(status.body.queuedAt as string).getTime() -
      new Date(status.body.submittedAt as string).getTime();
    expect(Math.round(heldBackMs / 60_000)).toBe(10);
    const delayed = await app.get(GradingQueueService).queue.getDelayed();
    expect(delayed.map((job) => job.data.submissionId)).toContain(firstId);

    // Graded, but the cooldown still holds back the next attempt
    await em.nativeUpdate(
      Submission,
      { id: firstId },
      { status: GradingStatusEnum.GRADED, grade: 5 },
    );
    const tooSoon = await submit();
    expect(tooSoon.status).toBe(409);
    expect(tooSoon.body.message).toContain('30 minutes');

    await em.nativeUpdate(
      Submission,
      { id: firstId },
      { createdAt: new Date(Date.now() - 31 * 60_000) },
    );
    expect((await submit()).status).toBe(201);

    // An empty value turns a setting off, and longer than a week is refused
    const patch = async (field: string, value: string) =>
      teacherAgent
        .patch(`/api/steps/${timedStepId}`)
        .set('X-CSRF-Token', await getCsrfToken(teacherAgent))
        .field(field, value);
    const cleared = await patch('resubmit_cooldown_minutes', '');
    expect(cleared.body).toMatchObject({
      resubmitCooldownMinutes: null,
      gradingDelayMinutes: 10,
    });
    expect((await patch('grading_delay_minutes', '10081')).status).toBe(400);
    expect((await patch('grading_delay_minutes', '0')).status).toBe(400);
  });

  it('should allow teacher to grade a submission (PATCH /api/submissions/:id)', async () => {
    const csrfToken = await getCsrfToken(teacherAgent);
    const res = await teacherAgent
      .patch(`/api/submissions/${submissionId}`)
      .set('X-CSRF-Token', csrfToken)
      .send({ grade: 45, feedback_html: '<p>Good job</p>' })
      .expect(200);

    expect(res.body.grade).toBe(45);
    expect(res.body.status).toBe(GradingStatusEnum.GRADED);
    expect(res.body.gradingFinishedAt).toEqual(expect.any(String));
  });

  it('should prevent student from grading a submission (PATCH /api/submissions/:id)', async () => {
    const csrfToken = await getCsrfToken(agent);
    await agent
      .patch(`/api/submissions/${submissionId}`)
      .set('X-CSRF-Token', csrfToken)
      .send({ grade: 100 })
      .expect(403);
  });

  it('should allow teacher to delete a submission (DELETE /api/submissions/:id)', async () => {
    const csrfToken = await getCsrfToken(teacherAgent);
    await teacherAgent
      .delete(`/api/submissions/${submissionId}`)
      .set('X-CSRF-Token', csrfToken)
      .expect(200);

    await agent.get(`/api/submissions/${submissionId}`).expect(404);
  });

  it('should prevent student from deleting a submission (DELETE /api/submissions/:id)', async () => {
    // Create a fresh submission to try to delete
    const csrfToken = await getCsrfToken(agent);
    const createRes = await agent
      .post('/api/submissions')
      .set('X-CSRF-Token', csrfToken)
      .field('step_id', stepTextId)
      .field('content', 'submission to try to delete')
      .expect(201);

    await agent
      .delete(`/api/submissions/${createRes.body.id}`)
      .set('X-CSRF-Token', csrfToken)
      .expect(403);
  });

  describe('closing an assignment', () => {
    let assignmentId: number;
    let textStep: number;
    let readStep: number;
    const past = new Date(Date.now() - 60_000).toISOString();
    const future = new Date(Date.now() + 3_600_000).toISOString();

    const setAssignment = async (body: object) => {
      const res = await teacherAgent
        .patch(`/api/assignments/${assignmentId}`)
        .set('X-CSRF-Token', await getCsrfToken(teacherAgent))
        .send(body)
        .expect(200);
      return res.body as { acceptsSubmissions: boolean };
    };
    const submit = async (from: ReturnType<typeof request.agent>) =>
      from
        .post('/api/submissions')
        .set('X-CSRF-Token', await getCsrfToken(from))
        .field('step_id', textStep)
        .field('content', 'an answer');
    const complete = async () =>
      agent
        .post(`/api/steps/${readStep}/complete`)
        .set('X-CSRF-Token', await getCsrfToken(agent));

    beforeAll(async () => {
      const created = await teacherAgent
        .post('/api/assignments')
        .set('X-CSRF-Token', await getCsrfToken(teacherAgent))
        .send({
          title: 'Closing',
          course_id: courseId,
          due_date: past,
          visableToStudents: true,
        })
        .expect(201);
      assignmentId = created.body.id;

      const em = orm.em.fork();
      const step = async (grading: GradingTypeEnum, type: SubmissionTypeEnum) =>
        teacherAgent
          .post('/api/steps')
          .set('X-CSRF-Token', await getCsrfToken(teacherAgent))
          .field('assignment_id', assignmentId)
          .field('title', type)
          .field('points', '5')
          .field(
            'grading_type_id',
            (await em.findOneOrFail(GradingType, { type: grading })).id,
          )
          .field(
            'submission_type_id',
            (await em.findOneOrFail(SubmissionType, { type })).id,
          )
          .expect(201);
      textStep = (
        await step(GradingTypeEnum.CHECKOFF, SubmissionTypeEnum.PlainText)
      ).body.id;
      readStep = (await step(GradingTypeEnum.NONE, SubmissionTypeEnum.None))
        .body.id;
    });

    it('refuses students once the due date has passed, but not the teacher', async () => {
      const list = await agent
        .get(`/api/assignments?courseId=${courseId}`)
        .expect(200);
      expect(list.body).toContainEqual(
        expect.objectContaining({
          id: assignmentId,
          isClosed: false,
          acceptsSubmissions: false,
        }),
      );
      expect((await submit(agent)).status).toBe(409);
      expect((await complete()).status).toBe(409);
      expect((await submit(teacherAgent)).status).toBe(201);
    });

    it('refuses students when closed by hand before the due date', async () => {
      const saved = await setAssignment({ due_date: future, isClosed: true });
      expect(saved.acceptsSubmissions).toBe(false);
      expect((await submit(agent)).status).toBe(409);
    });

    it('takes late work when that is allowed', async () => {
      const saved = await setAssignment({
        due_date: past,
        isClosed: false,
        allowLateSubmissions: true,
      });
      expect(saved.acceptsSubmissions).toBe(true);
      expect((await submit(agent)).status).toBe(201);
      expect((await complete()).status).toBe(201);
    });

    it('does not let a student reopen it', async () => {
      await agent
        .patch(`/api/assignments/${assignmentId}`)
        .set('X-CSRF-Token', await getCsrfToken(agent))
        .send({ allowLateSubmissions: true })
        .expect(403);
    });
  });
});
