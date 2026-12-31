import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { createValidationPipe } from '../src/common/validation/validationExceptionFactory';
import request from 'supertest';
import { App } from 'supertest/types';
import cookieParser from 'cookie-parser';
import argon2 from 'argon2';
import path from 'path';
import { MikroORM } from '@mikro-orm/core';
import { AppModule } from '../src/app.module';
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
import { StepProgressionModeEnum } from '../src/steps/enums/stepProgressionMode.enum';
import { GradingQueueService } from '../src/submissions/grading-queue.service';
import { GradingRun } from '../src/grading-runs/entities/grading-run.entity';
import { Submission } from '../src/submissions/entities/submission.entity';
import { GradingStatusEnum } from '../src/submissions/enums/gradingStatus.enum';
import { GradingRunTriggerEnum } from '../src/grading-runs/enums/gradingRunTrigger.enum';
import { RerunLatestResponseDto } from '../src/grading-runs/dto/grading-run.dto';
import { passGraderCheck } from './helpers/factories';
import { GradingRunPhaseEnum } from '../src/grading-runs/enums/gradingRunPhase.enum';

type Agent = ReturnType<typeof request.agent>;

describe('GradingRunsController (e2e)', () => {
  let app: INestApplication<App>;
  let orm: MikroORM;
  let teacher: Agent;
  let student: Agent;
  let ta: Agent;
  let otherTeacher: Agent;
  let courseId: number;
  let assignmentId: number;
  let stepId: number;
  let studentRunId: number;
  let studentSubmissionId: number;

  const stamp = Date.now();
  const password = 'e2ePassword123';
  const emails = {
    teacher: `runs.teacher.${stamp}@test.local`,
    otherTeacher: `runs.other.${stamp}@test.local`,
    student: `runs.student.${stamp}@test.local`,
    ta: `runs.ta.${stamp}@test.local`,
  };

  const csrf = async (agent: Agent) =>
    (await agent.get('/api/auth/csrf-token').expect(200)).body.token as string;

  const login = async (email: string) => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/api/auth/login').send({ email, password }).expect(201);
    // The agent attaches cookies when a request is created, so set the CSRF cookie now;
    // later `.set('X-CSRF-Token', await csrf(agent))` calls then match it
    await csrf(agent);
    return agent;
  };

  const register = async (email: string) => {
    const agent = request.agent(app.getHttpServer());
    const res = await agent
      .post('/api/auth/register')
      .send({ email, password, firstName: 'Test', lastName: 'User' })
      .expect(201);
    return res.body.id as number;
  };

  const submitZip = async (agent: Agent) => {
    const res = await agent
      .post('/api/submissions')
      .set('X-CSRF-Token', await csrf(agent))
      .field('step_id', stepId)
      .attach('file', path.join(__dirname, 'testingZips/submission.zip'))
      .expect(201);
    return res.body.id as number;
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
    const hashed = await argon2.hash(password);
    const teacherUser = em.create(User, {
      email: emails.teacher,
      firstName: 'Test',
      lastName: 'User',
      hashedPassword: hashed,
      roles: [Role.TEACHER],
    });
    const otherTeacherUser = em.create(User, {
      email: emails.otherTeacher,
      firstName: 'Test',
      lastName: 'User',
      hashedPassword: hashed,
      roles: [Role.TEACHER],
    });
    const course = em.create(Course, {
      title: 'Runs Course',
      sequence_number: 1,
      semester: Semester.Fall,
      year: 2026,
      teacher: teacherUser,
    });
    const autograde = em.create(GradingType, {
      type: GradingTypeEnum.AUTOGRADE,
    });
    const fileType = em.create(SubmissionType, {
      type: SubmissionTypeEnum.FileUpload,
    });
    em.persist([teacherUser, otherTeacherUser, course, autograde, fileType]);
    await em.flush();
    const assignment = em.create(Assignment, {
      title: 'Runs Assignment',
      course,
      visableToStudents: true,
      stepProgressionMode: StepProgressionModeEnum.FREE,
    });
    em.persist(assignment);
    await em.flush();
    courseId = course.id;
    assignmentId = assignment.id;

    const studentId = await register(emails.student);
    const taId = await register(emails.ta);
    await register(emails.otherTeacher).catch(() => undefined);

    teacher = await login(emails.teacher);
    for (const [userId, role] of [
      [studentId, CourseMembershipRole.STUDENT],
      [taId, CourseMembershipRole.TEACHING_ASSISTANT],
    ] as const) {
      await teacher
        .post(`/api/courses/${courseId}/member`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send({ userId, role })
        .expect(201);
    }

    const stepRes = await teacher
      .post('/api/steps')
      .set('X-CSRF-Token', await csrf(teacher))
      .field('assignment_id', assignmentId)
      .field('title', 'Autograded Step')
      .field('points', '10')
      .field('order', '1')
      .field('grading_type_id', autograde.id)
      .field('submission_type_id', fileType.id)
      .attach('file', path.join(__dirname, 'testingZips/basic-grader.zip'))
      .expect(201);
    stepId = stepRes.body.id;
    await passGraderCheck(orm.em.fork(), stepId);

    student = await login(emails.student);
    ta = await login(emails.ta);
    otherTeacher = await login(emails.otherTeacher);
  });

  afterAll(async () => {
    // No worker runs in tests, so clear the jobs added here
    await app.get(GradingQueueService).queue.obliterate({ force: true });
    await orm.close(true);
    await app.close();
  });

  it('records a QUEUED run when a student submits to an autograded step', async () => {
    studentSubmissionId = await submitZip(student);

    const em = orm.em.fork();
    const runs = await em.find(GradingRun, {
      submission: studentSubmissionId,
    });
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      runNumber: 1,
      trigger: GradingRunTriggerEnum.SUBMISSION,
      status: GradingStatusEnum.QUEUED,
    });
    expect(runs[0].graderFileName).toEqual(expect.any(String));
    expect(runs[0].jobId).toEqual(expect.any(String));
    studentRunId = runs[0].id;
  });

  it('lists the run for the course teacher', async () => {
    const res = await teacher.get('/api/grading-runs').expect(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0]).toMatchObject({
      id: studentRunId,
      status: GradingStatusEnum.QUEUED,
      studentEmail: emails.student,
      courseId,
      assignmentId,
      stepId,
      isStaffSubmission: false,
      graderChanged: false,
    });
    expect(res.body.nextCursor).toBeNull();
  });

  it('lists the run for a TA of the course', async () => {
    const res = await ta.get('/api/grading-runs').expect(200);
    expect(res.body.items.map((r: { id: number }) => r.id)).toEqual([
      studentRunId,
    ]);
  });

  it("hides runs from another teacher's view", async () => {
    const res = await otherTeacher.get('/api/grading-runs').expect(200);
    expect(res.body.items).toEqual([]);
    await otherTeacher.get(`/api/grading-runs/${studentRunId}`).expect(404);
    await otherTeacher
      .get(`/api/grading-runs/${studentRunId}/files/submission`)
      .expect(404);
  });

  it('forbids students', async () => {
    await student.get('/api/grading-runs').expect(403);
    await student.get('/api/grading-runs/summary').expect(403);
    await student.get(`/api/grading-runs/${studentRunId}`).expect(403);
    await student
      .get(`/api/grading-runs/${studentRunId}/files/submission`)
      .expect(403);
  });

  it('filters out staff submissions when includeStaff=false', async () => {
    await submitZip(teacher);

    const all = await teacher.get('/api/grading-runs').expect(200);
    expect(all.body.items).toHaveLength(2);
    expect(
      all.body.items.filter(
        (r: { isStaffSubmission: boolean }) => r.isStaffSubmission,
      ),
    ).toHaveLength(1);

    const studentsOnly = await teacher
      .get('/api/grading-runs?includeStaff=false')
      .expect(200);
    expect(studentsOnly.body.items.map((r: { id: number }) => r.id)).toEqual([
      studentRunId,
    ]);
  });

  it('gives each queued run its place, whatever part of the queue is asked for', async () => {
    const positions = async (query: string) => {
      const res = await teacher.get(`/api/grading-runs${query}`).expect(200);
      return (
        res.body.items as { id: number; queuePosition: number | null }[]
      ).map((r) => [r.id, r.queuePosition]);
    };
    const [[teacherRunId]] = await positions('');
    expect(await positions('')).toEqual([
      [teacherRunId, 2],
      [studentRunId, 1],
    ]);
    // Counted over the whole queue, not the page
    expect(await positions('?limit=1')).toEqual([[teacherRunId, 2]]);

    const detail = await teacher
      .get(`/api/grading-runs/${teacherRunId}`)
      .expect(200);
    expect(detail.body.queuePosition).toBe(2);

    // Once the first run starts, the one behind it moves up
    const em = orm.em.fork();
    await em.nativeUpdate(
      GradingRun,
      { id: studentRunId },
      { status: GradingStatusEnum.RUNNING },
    );
    expect(await positions('')).toEqual([
      [teacherRunId, 1],
      [studentRunId, null],
    ]);
    await em.nativeUpdate(
      GradingRun,
      { id: studentRunId },
      { status: GradingStatusEnum.QUEUED },
    );
  });

  it('filters by status, assignment and student, and paginates', async () => {
    const queued = await teacher
      .get(`/api/grading-runs?status=QUEUED&assignmentId=${assignmentId}`)
      .expect(200);
    expect(queued.body.items).toHaveLength(2);

    const graded = await teacher
      .get('/api/grading-runs?status=GRADED')
      .expect(200);
    expect(graded.body.items).toEqual([]);

    const byStudent = await teacher
      .get('/api/grading-runs?student=runs.student')
      .expect(200);
    expect(byStudent.body.items).toHaveLength(1);

    const page1 = await teacher.get('/api/grading-runs?limit=1').expect(200);
    expect(page1.body.items).toHaveLength(1);
    expect(page1.body.nextCursor).toEqual(expect.any(Number));
    const page2 = await teacher
      .get(`/api/grading-runs?limit=1&cursor=${page1.body.nextCursor}`)
      .expect(200);
    expect(page2.body.items).toHaveLength(1);
    expect(page2.body.items[0].id).not.toBe(page1.body.items[0].id);
  });

  it('shows logs and the failure on the run detail', async () => {
    // Simulate what the worker records when a grader fails
    const em = orm.em.fork();
    const run = await em.findOneOrFail(GradingRun, studentRunId);
    const startedAt = new Date(Date.now() - 3000);
    em.assign(run, {
      status: GradingStatusEnum.ERROR,
      startedAt,
      finishedAt: new Date(startedAt.getTime() + 2000),
      exitCode: 1,
      phase: GradingRunPhaseEnum.RUN,
      errorReason: 'Grader exited with code 1',
      stdout: 'Running instructor tests...\n',
      stderr: 'AssertionError: expected 2 to equal 3\n',
      workerId: 'test-host:1',
    });
    const submission = await em.findOneOrFail(Submission, studentSubmissionId);
    em.assign(submission, {
      status: GradingStatusEnum.ERROR,
      gradingError: 'Grader exited with code 1',
    });
    await em.flush();

    const res = await teacher
      .get(`/api/grading-runs/${studentRunId}`)
      .expect(200);
    expect(res.body).toMatchObject({
      id: studentRunId,
      status: GradingStatusEnum.ERROR,
      exitCode: 1,
      phase: GradingRunPhaseEnum.RUN,
      durationMs: 2000,
      stdout: 'Running instructor tests...\n',
      stderr: 'AssertionError: expected 2 to equal 3\n',
      workerId: 'test-host:1',
      submissionFileAvailable: true,
      graderFileAvailable: true,
      canRerun: true,
    });
    expect(res.body.submissionRuns).toHaveLength(1);
  });

  it('summarizes counts and failing steps', async () => {
    const res = await teacher.get('/api/grading-runs/summary').expect(200);
    expect(res.body.counts).toMatchObject({
      queued: 1,
      error: 1,
      total: 2,
    });
    expect(res.body.medianDurationMs).toBe(2000);
    expect(res.body.failingSteps).toEqual([
      expect.objectContaining({
        stepId,
        totalRuns: 2,
        failedRuns: 1,
        topError: 'Grader exited with code 1',
      }),
    ]);

    // The status filter narrows the table, not the summary: the rate still counts every run
    const filtered = await teacher
      .get('/api/grading-runs/summary?status=ERROR')
      .expect(200);
    expect(filtered.body.counts).toEqual(res.body.counts);
    expect(filtered.body.failingSteps[0].totalRuns).toBe(2);
  });

  it('reports queue health', async () => {
    const res = await teacher.get('/api/grading-runs/health').expect(200);
    expect(res.body).toMatchObject({ queued: 1, running: 0 });
    expect(res.body.oldestQueuedAt).toEqual(expect.any(String));
  });

  it('downloads the submission and grader zips for staff', async () => {
    const sub = await teacher
      .get(`/api/grading-runs/${studentRunId}/files/submission`)
      .expect(200);
    expect(sub.headers['content-type']).toContain('application/zip');
    expect(sub.headers['content-disposition']).toContain('attachment');

    await ta.get(`/api/grading-runs/${studentRunId}/files/grader`).expect(200);
  });

  it('shows a submission with its runs to staff of the course only', async () => {
    const res = await teacher
      .get(`/api/grading-runs/submissions/${studentSubmissionId}`)
      .expect(200);
    expect(res.body).toMatchObject({
      id: studentSubmissionId,
      attemptNumber: 1,
      status: GradingStatusEnum.ERROR,
      gradingError: 'Grader exited with code 1',
      studentEmail: emails.student,
      stepId,
      isAutograded: true,
      submissionFileAvailable: true,
      canRerun: true,
    });
    expect(res.body.runs).toEqual([
      expect.objectContaining({
        id: studentRunId,
        status: GradingStatusEnum.ERROR,
        submissionId: studentSubmissionId,
      }),
    ]);
    expect(res.body.attempts).toEqual([
      expect.objectContaining({ id: studentSubmissionId, attemptNumber: 1 }),
    ]);

    await ta
      .get(`/api/grading-runs/submissions/${studentSubmissionId}`)
      .expect(200);
    const file = await ta
      .get(`/api/grading-runs/submissions/${studentSubmissionId}/file`)
      .expect(200);
    expect(file.headers['content-type']).toContain('application/zip');

    await otherTeacher
      .get(`/api/grading-runs/submissions/${studentSubmissionId}`)
      .expect(404);
    await otherTeacher
      .get(`/api/grading-runs/submissions/${studentSubmissionId}/file`)
      .expect(404);
    await student
      .get(`/api/grading-runs/submissions/${studentSubmissionId}`)
      .expect(403);
  });

  /** The teacher's own submission from earlier, which stays queued (no worker runs here). */
  const staffSubmissionId = async () =>
    (
      await orm.em.fork().findOneOrFail(Submission, {
        solution: { step: stepId, user: { email: emails.teacher } },
      })
    ).id;

  it("re-runs each student's latest submission on a step as new REGRADE runs", async () => {
    await student
      .post('/api/grading-runs/rerun-latest')
      .set('X-CSRF-Token', await csrf(student))
      .send({ stepId })
      .expect(403);

    const res = await teacher
      .post('/api/grading-runs/rerun-latest')
      .set('X-CSRF-Token', await csrf(teacher))
      .send({ stepId })
      .expect(201);
    // The failed student submission is queued; the still-queued staff one is skipped
    const body = res.body as RerunLatestResponseDto;
    expect(body.requeued).toBe(1);
    expect(body.skipped.map((s) => s.submissionId)).toEqual([
      await staffSubmissionId(),
    ]);
    expect(body.skipped[0].reason).toContain('current status: QUEUED');

    const em = orm.em.fork();
    const runs = await em.find(
      GradingRun,
      { submission: studentSubmissionId },
      { orderBy: { runNumber: 'asc' }, populate: ['requestedBy'] },
    );
    expect(runs.map((r) => [r.runNumber, r.trigger, r.status])).toEqual([
      [1, GradingRunTriggerEnum.SUBMISSION, GradingStatusEnum.ERROR],
      [2, GradingRunTriggerEnum.REGRADE, GradingStatusEnum.QUEUED],
    ]);
    expect(runs[1].requestedBy?.email).toBe(emails.teacher);

    // The submission is being graded again, so it can't be re-run until that finishes
    const detail = await teacher
      .get(`/api/grading-runs/${studentRunId}`)
      .expect(200);
    expect(detail.body.canRerun).toBe(false);
    expect(detail.body.submissionRuns).toHaveLength(2);
  });

  /** Mark the student's submission and its latest run as graded. */
  const markGraded = async (grade: number) => {
    const em = orm.em.fork();
    const submission = await em.findOneOrFail(Submission, studentSubmissionId, {
      populate: ['solution'],
    });
    em.assign(submission, { status: GradingStatusEnum.GRADED, grade });
    const latest = await em.findOneOrFail(
      GradingRun,
      { submission: studentSubmissionId },
      { orderBy: { runNumber: 'desc' } },
    );
    em.assign(latest, { status: GradingStatusEnum.GRADED, finalScore: grade });
    await em.flush();
    return submission.solution.attempts;
  };

  it('re-runs a single run as a new run of the same submission', async () => {
    const attempts = await markGraded(6);

    await student
      .post(`/api/grading-runs/${studentRunId}/rerun`)
      .set('X-CSRF-Token', await csrf(student))
      .expect(403);

    const detail = await teacher
      .get(`/api/grading-runs/${studentRunId}`)
      .expect(200);
    expect((detail.body as { canRerun: boolean }).canRerun).toBe(true);

    // Two staff press re-run at the same moment: only one of them queues it
    const [teacherToken, taToken] = [await csrf(teacher), await csrf(ta)];
    const responses = await Promise.all([
      teacher
        .post(`/api/grading-runs/${studentRunId}/rerun`)
        .set('X-CSRF-Token', teacherToken),
      ta
        .post(`/api/grading-runs/${studentRunId}/rerun`)
        .set('X-CSRF-Token', taToken),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
    const winner = responses.find((r) => r.status === 201);
    const newRun = await orm.em
      .fork()
      .findOneOrFail(GradingRun, (winner?.body as { runId: number }).runId, {
        populate: ['submission'],
      });
    expect(newRun).toMatchObject({
      runNumber: 3,
      trigger: GradingRunTriggerEnum.REGRADE,
      status: GradingStatusEnum.QUEUED,
    });
    expect(newRun.submission.id).toBe(studentSubmissionId);
    expect(
      await orm.em
        .fork()
        .count(GradingRun, { submission: studentSubmissionId }),
    ).toBe(3);

    // Already queued again
    await teacher
      .post(`/api/grading-runs/${studentRunId}/rerun`)
      .set('X-CSRF-Token', await csrf(teacher))
      .expect(409);

    const submission = await orm.em
      .fork()
      .findOneOrFail(Submission, studentSubmissionId, {
        populate: ['solution'],
      });
    expect(submission.solution.attempts).toBe(attempts);
  });

  it('records a REGRADE run from the single-submission re-run endpoint', async () => {
    const em = orm.em.fork();
    const submission = await em.findOneOrFail(Submission, studentSubmissionId);
    em.assign(submission, { status: GradingStatusEnum.ERROR });
    await em.flush();

    await ta
      .post(`/api/submissions/${studentSubmissionId}/regrade`)
      .set('X-CSRF-Token', await csrf(ta))
      .expect(201);

    const runs = await orm.em
      .fork()
      .find(GradingRun, { submission: studentSubmissionId });
    expect(runs).toHaveLength(4);
  });

  it("leaves older attempts alone and keeps the latest's grade until it is re-graded", async () => {
    await markGraded(5);
    const newerSubmissionId = await submitZip(student);
    const em = orm.em.fork();
    const newer = await em.findOneOrFail(Submission, newerSubmissionId, {
      populate: ['solution'],
    });
    em.assign(newer, { status: GradingStatusEnum.GRADED, grade: 8 });
    await em.flush();
    const attempts = newer.solution.attempts;

    const res = await ta
      .post('/api/grading-runs/rerun-latest')
      .set('X-CSRF-Token', await csrf(ta))
      .send({ stepId })
      .expect(201);
    const body = res.body as RerunLatestResponseDto;
    expect(body.requeued).toBe(1);
    expect(body.skipped.map((s) => s.submissionId)).toEqual([
      await staffSubmissionId(),
    ]);

    const runCount = (submission: number) =>
      orm.em.fork().count(GradingRun, { submission });
    expect(await runCount(studentSubmissionId)).toBe(4);
    expect(await runCount(newerSubmissionId)).toBe(2);

    const after = await orm.em
      .fork()
      .findOneOrFail(Submission, newerSubmissionId, {
        populate: ['solution'],
      });
    expect(after.status).toBe(GradingStatusEnum.QUEUED);
    // The old grade stays until the new run replaces it
    expect(after.grade).toBe(8);
    expect(after.solution.attempts).toBe(attempts);
  });

  it('removes runs with their submission', async () => {
    await teacher
      .delete(`/api/submissions/${studentSubmissionId}`)
      .set('X-CSRF-Token', await csrf(teacher))
      .expect(200);
    const runs = await orm.em
      .fork()
      .find(GradingRun, { submission: studentSubmissionId });
    expect(runs).toEqual([]);
  });
});
