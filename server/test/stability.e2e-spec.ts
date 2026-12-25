import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { EntityManager } from '@mikro-orm/postgresql';
import { connect } from 'net';
import { App } from 'supertest/types';
import { createTestApp, TestApp } from './helpers/app';
import { Agent, anonymous, csrf, loginAs } from './helpers/auth';
import {
  enroll,
  LookupTypes,
  seedAssignment,
  seedCourse,
  seedLookupTypes,
  seedStep,
  seedUser,
} from './helpers/factories';
import { Role } from '../src/users/enums/role.enum';
import { Assignment } from '../src/assignments/entities/assignment.entity';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { GradingRun } from '../src/grading-runs/entities/grading-run.entity';
import { GradingWorkerModule } from '../src/grading-worker.module';
import { GradingWorker } from '../src/submissions/grading-worker.service';
import { GradingQueueService } from '../src/submissions/grading-queue.service';
import { Solution } from '../src/submissions/entities/solution.entity';
import { Submission } from '../src/submissions/entities/submission.entity';
import { GradingStatusEnum } from '../src/submissions/enums/gradingStatus.enum';

// What once crashed the server, lost a grade or slipped past a check when requests raced
describe('Stability (e2e)', () => {
  let ctx: TestApp;
  let app: INestApplication<App>;
  let types: LookupTypes;
  let assignment: Assignment;
  let student: Agent;

  const newStep = (
    gradingType: GradingTypeEnum,
    overrides: Parameters<typeof seedStep>[3] = {},
  ) =>
    seedStep(
      ctx.orm.em.fork(),
      assignment,
      {
        gradingType: types.grading[gradingType],
        submissionType: types.submission[SubmissionTypeEnum.PlainText],
      },
      overrides,
    );

  const submit = async (stepId: number) => {
    const token = await csrf(student);
    return () =>
      student
        .post('/api/submissions')
        .set('X-CSRF-Token', token)
        .send({ step_id: stepId, content: 'answer' });
  };

  const saved = async (stepId: number) => {
    const em = ctx.orm.em.fork();
    const solutions = await em.find(Solution, { step: stepId });
    return {
      solutions: solutions.length,
      attempts: solutions[0]?.attempts,
      submissions: await em.count(Submission, { solution: { step: stepId } }),
      runs: await em.count(GradingRun, { step: stepId }),
    };
  };

  beforeAll(async () => {
    ctx = await createTestApp();
    app = ctx.app;
    const em = ctx.orm.em.fork();
    types = await seedLookupTypes(em);
    const teacher = await seedUser(em, Role.TEACHER);
    const studentUser = await seedUser(em, Role.STUDENT);
    const course = await seedCourse(em, teacher);
    await enroll(em, course, studentUser);
    assignment = await seedAssignment(em, course);
    student = await loginAs(app, studentUser.email);
    await app.listen(0);
  });

  afterAll(async () => {
    await ctx?.close();
  });

  describe('submissions sent at the same moment', () => {
    it.each([
      [GradingTypeEnum.CHECKOFF, 0],
      [GradingTypeEnum.AUTOGRADE, 1],
    ])('takes one and refuses the rest: %s', async (type, runs) => {
      const step = await newStep(type, {
        max_attempts: 2,
        gradingFileName: 'grader.zip',
      });
      const send = await submit(step.id);

      const statuses = (
        await Promise.all(Array.from({ length: 8 }, () => send()))
      ).map((res) => res.status);

      expect(statuses.sort()).toEqual([201, ...Array<number>(7).fill(409)]);
      await expect(saved(step.id)).resolves.toEqual({
        solutions: 1,
        attempts: 1,
        submissions: 1,
        runs,
      });
    });

    it('gives the attempt back when grading cannot be queued', async () => {
      const step = await newStep(GradingTypeEnum.AUTOGRADE, {
        gradingFileName: 'grader.zip',
      });
      const send = await submit(step.id);
      const add = vi
        .spyOn(app.get(GradingQueueService).queue, 'add')
        .mockRejectedValue(new Error('Redis is down'));
      try {
        await send().expect(503);
      } finally {
        add.mockRestore();
      }
      await expect(saved(step.id)).resolves.toEqual({
        solutions: 1,
        attempts: 0,
        submissions: 0,
        runs: 0,
      });
      await send().expect(201);
    });
  });

  it('saves the grade of a program that printed a NUL', async () => {
    const step = await newStep(GradingTypeEnum.AUTOGRADE, {
      gradingFileName: 'grader.zip',
    });
    const send = await submit(step.id);
    const { id } = (await send().expect(201)).body as { id: number };

    // What src/worker.ts runs, but never started, so it takes no jobs
    const workerModule = await Test.createTestingModule({
      imports: [GradingWorkerModule],
    }).compile();
    try {
      const em = workerModule.get(EntityManager).fork();
      const run = await em.findOneOrFail(GradingRun, { submission: id });
      await workerModule
        .get(GradingWorker)
        .applyGrade(id, 7, 'Good\u0000 work', em, {
          run,
          outcome: { stdout: 'a\u0000b', rawOutput: '\u0000', exitCode: 0 },
        });
    } finally {
      await workerModule.close();
    }

    const em = ctx.orm.em.fork();
    await expect(em.findOneOrFail(Submission, { id })).resolves.toMatchObject({
      status: GradingStatusEnum.GRADED,
      grade: 7,
      feedback_html: 'Good work',
    });
    await expect(
      em.findOneOrFail(GradingRun, { submission: id }),
    ).resolves.toMatchObject({ stdout: 'ab', rawOutput: '' });
  });

  describe('WebSocket upgrades that are not a shell', () => {
    const upgrade = async (target: string, hangUp = false) => {
      const port = Number(new URL(await app.getUrl()).port);
      return new Promise<string>((resolve) => {
        const socket = connect(port, '127.0.0.1', () => {
          socket.write(
            `GET ${target} HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`,
          );
          if (hangUp) setTimeout(() => socket.resetAndDestroy(), 20);
        });
        let reply = '';
        socket.on('data', (chunk) => (reply += chunk.toString()));
        socket.on('error', () => undefined);
        socket.on('close', () => resolve(reply.split('\r\n')[0]));
      });
    };

    // An uncaught exception here would end the process, and fail the test run
    it.each(['//', '/%zz', '/api/courses', '/api/sandbox-sessions/x/shell'])(
      'answers 404 to %s',
      async (target) => {
        await expect(upgrade(target)).resolves.toBe('HTTP/1.1 404 Not Found');
      },
    );

    it('survives a client that hangs up', async () => {
      await Promise.all(
        Array.from({ length: 5 }, () => upgrade('/api/courses', true)),
      );
      await anonymous(app).get('/api/health').expect(200);
    });
  });
});
