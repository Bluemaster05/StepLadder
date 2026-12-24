import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { EntityManager } from '@mikro-orm/core';
import { promises as fs } from 'fs';
import path from 'path';
import { gunzipSync, gzipSync } from 'zlib';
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
import { Role } from '../src/users/enums/role.enum';
import { CourseMembershipRole } from '../src/courses/enums/course-membership-role.enum';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { GradingStatusEnum } from '../src/submissions/enums/gradingStatus.enum';
import { GradingRun } from '../src/grading-runs/entities/grading-run.entity';
import { GradingRunTriggerEnum } from '../src/grading-runs/enums/gradingRunTrigger.enum';
import { Submission } from '../src/submissions/entities/submission.entity';
import {
  ActivityStatusEnum,
  type ActivitySummary,
} from '../src/submissions/activityLog';
import { getActivityLogsDir } from '../src/common/functions/storagePaths';

const configBody = {
  name: 'Traced grader',
  image: 'node:20-bullseye',
  networkAccess: 'NONE',
  timeoutSeconds: 60,
  memoryMb: 512,
  inputFilePath: 'teachers/assignment.json',
  outputFilePath: 'out/out.json',
  reportFilePath: null,
  studentDir: 'student',
  graderDir: 'teachers',
  textAnswerFileName: 'answer.txt',
  command: 'bash teachers/run.sh',
  workingDir: '.',
  unwrapSingleFolder: true,
};

const summary: ActivitySummary = {
  totalEvents: 12,
  processesStarted: 3,
  programs: [{ detail: '/bin/rm', result: '0', count: 1 }],
  network: [
    { detail: 'connect 10.0.0.1:80', result: '-1 ENETUNREACH', count: 1 },
  ],
  fileOperations: [
    { detail: 'unlinkat teachers/tests.js', result: '0', count: 1 },
  ],
  permissionChanges: [],
  securityCalls: [],
  fileOpens: [],
  workspaceChanges: [
    { path: 'teachers/tests.js', type: 'file', change: 'deleted' },
  ],
  graderFilesChanged: ['teachers/tests.js'],
  incomplete: false,
};

const logText =
  '12 10:00:00.000001 unlinkat(AT_FDCWD, "teachers/tests.js", 0) = 0 <0.1>\n';

describe('Grading activity log (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let em: EntityManager;

  let teacher: Agent;
  let ta: Agent;
  let student: Agent;
  let otherTeacher: Agent;

  let tracedRunId: number;
  let plainRunId: number;
  let tracedSubmissionId: number;
  const logName = () => `run-${tracedRunId}.log.gz`;
  const logPath = () => path.join(getActivityLogsDir(), logName());

  const send = async (
    agent: Agent,
    method: 'post' | 'patch',
    url: string,
    body: object,
  ) =>
    agent[method](url)
      .set('X-CSRF-Token', await csrf(agent))
      .send(body);

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    em = ctx.orm.em.fork();
    const types = await seedLookupTypes(em);

    const teacherUser = await seedUser(em, Role.TEACHER);
    const otherTeacherUser = await seedUser(em, Role.TEACHER, 'other-teacher');
    const taUser = await seedUser(em, Role.STUDENT, 'ta');
    const studentUser = await seedUser(em, Role.STUDENT);
    const course = await seedCourse(em, teacherUser);
    await seedCourse(em, otherTeacherUser, 'Other');
    await enroll(em, course, taUser, CourseMembershipRole.TEACHING_ASSISTANT);
    await enroll(em, course, studentUser);
    const assignment = await seedAssignment(em, course);
    const step = await seedStep(
      em,
      assignment,
      {
        gradingType: types.grading[GradingTypeEnum.AUTOGRADE],
        submissionType: types.submission[SubmissionTypeEnum.PlainText],
      },
      { gradingFileName: 'grader.zip' },
    );

    const solution = await seedSolution(em, studentUser, step, { attempts: 2 });
    const traced = await seedSubmission(em, solution, {
      status: GradingStatusEnum.GRADED,
      grade: 5,
    });
    const plain = await seedSubmission(em, solution, {
      status: GradingStatusEnum.GRADED,
      grade: 5,
    });
    tracedSubmissionId = traced.id;

    const tracedRun = em.create(GradingRun, {
      submission: traced,
      step,
      runNumber: 1,
      trigger: GradingRunTriggerEnum.SUBMISSION,
      status: GradingStatusEnum.GRADED,
      activityStatus: ActivityStatusEnum.RECORDED,
      activitySummary: summary,
    });
    const plainRun = em.create(GradingRun, {
      submission: plain,
      step,
      runNumber: 1,
      trigger: GradingRunTriggerEnum.SUBMISSION,
      status: GradingStatusEnum.GRADED,
    });
    await em.persist([tracedRun, plainRun]).flush();
    tracedRunId = tracedRun.id;
    plainRunId = plainRun.id;

    const gz = gzipSync(logText);
    await fs.mkdir(getActivityLogsDir(), { recursive: true });
    await fs.writeFile(logPath(), gz);
    tracedRun.activityFileName = logName();
    tracedRun.activityBytes = gz.length;
    await em.flush();

    teacher = await loginAs(app, teacherUser.email);
    ta = await loginAs(app, taUser.email);
    student = await loginAs(app, studentUser.email);
    otherTeacher = await loginAs(app, otherTeacherUser.email);
  });

  afterAll(async () => {
    await fs.rm(logPath(), { force: true });
    await ctx.close();
  });

  describe('grader config settings', () => {
    it('are off unless the teacher turns them on', async () => {
      const res = await send(
        teacher,
        'post',
        '/api/grader-configs',
        configBody,
      );
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        recordActivity: false,
        recordFileOpens: false,
      });
    });

    it('can be turned on, and file opens only count with the log on', async () => {
      const created = await send(teacher, 'post', '/api/grader-configs', {
        ...configBody,
        name: 'Traced',
        recordActivity: true,
        recordFileOpens: true,
      });
      expect(created.status).toBe(201);
      expect(created.body).toMatchObject({
        recordActivity: true,
        recordFileOpens: true,
      });

      const off = await send(
        teacher,
        'patch',
        `/api/grader-configs/${created.body.id}`,
        { recordActivity: false },
      );
      expect(off.body).toMatchObject({
        recordActivity: false,
        recordFileOpens: false,
      });
    });

    it('must be booleans', async () => {
      const res = await send(teacher, 'post', '/api/grader-configs', {
        ...configBody,
        recordActivity: 'yes',
      });
      expect(res.status).toBe(400);
    });
  });

  describe('run detail', () => {
    it('shows the teacher the activity summary and that the log can be downloaded', async () => {
      const res = await teacher
        .get(`/api/grading-runs/${tracedRunId}`)
        .expect(200);
      expect(res.body).toMatchObject({
        activityStatus: ActivityStatusEnum.RECORDED,
        activityFileAvailable: true,
        activityBytes: expect.any(Number),
        activitySummary: summary,
      });
    });

    it('shows TAs the activity too', async () => {
      const res = await ta.get(`/api/grading-runs/${tracedRunId}`).expect(200);
      expect(res.body.activityStatus).toBe(ActivityStatusEnum.RECORDED);
      expect(res.body.activitySummary).toEqual(summary);
    });

    it('reports a run without a log as not requested', async () => {
      const res = await teacher
        .get(`/api/grading-runs/${plainRunId}`)
        .expect(200);
      expect(res.body).toMatchObject({
        activityStatus: ActivityStatusEnum.NOT_REQUESTED,
        activityFileAvailable: false,
        activityBytes: null,
        activitySummary: null,
      });
    });
  });

  describe('GET /api/grading-runs/:id/files/activity', () => {
    it('downloads the gzipped log for the teacher and TAs', async () => {
      for (const agent of [teacher, ta]) {
        const res = await agent
          .get(`/api/grading-runs/${tracedRunId}/files/activity`)
          .buffer(true)
          .parse((response, done) => {
            const chunks: Buffer[] = [];
            response.on('data', (chunk: Buffer) => chunks.push(chunk));
            response.on('end', () => done(null, Buffer.concat(chunks)));
          })
          .expect(200);

        expect(res.headers['content-type']).toBe('application/gzip');
        expect(res.headers['content-disposition']).toBe(
          `attachment; filename="activity-run-${tracedRunId}.log.gz"`,
        );
        expect(gunzipSync(res.body as Buffer).toString()).toBe(logText);
      }
    });

    it('is closed to students and other teachers', async () => {
      await student
        .get(`/api/grading-runs/${tracedRunId}/files/activity`)
        .expect(403);
      await otherTeacher
        .get(`/api/grading-runs/${tracedRunId}/files/activity`)
        .expect(404);
    });

    it('returns 404 for a run without a log', async () => {
      const res = await teacher
        .get(`/api/grading-runs/${plainRunId}/files/activity`)
        .expect(404);
      expect(res.body.message).toBe('This run has no activity log');
    });
  });

  describe('when the submission is deleted', () => {
    it('deletes its activity log too', async () => {
      await expect(fs.access(logPath())).resolves.toBeUndefined();

      await teacher
        .delete(`/api/submissions/${tracedSubmissionId}`)
        .set('X-CSRF-Token', await csrf(teacher))
        .expect(200);

      await expect(fs.access(logPath())).rejects.toThrow();
      expect(
        await em.fork().findOne(Submission, tracedSubmissionId),
      ).toBeNull();
      expect(await em.fork().findOne(GradingRun, tracedRunId)).toBeNull();
    });
  });
});
