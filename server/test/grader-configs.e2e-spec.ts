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
import { Step } from '../src/steps/entities/step.entity';
import { StepCompletionCriterionEnum } from '../src/steps/enums/stepCompletionCriterion.enum';
import {
  getPlatformSettings,
  getSystemDefaultConfig,
  resolveConfigForStep,
} from '../src/grader-configs/graderConfigStore';
import { passGraderCheck } from './helpers/factories';
import { BUILT_IN_GRADER_CONFIG } from '../src/grader-configs/graderConfigDefaults';

type Agent = ReturnType<typeof request.agent>;

describe('GraderConfigsController (e2e)', () => {
  let app: INestApplication<App>;
  let orm: MikroORM;
  let admin: Agent;
  let teacher: Agent;
  let otherTeacher: Agent;
  let student: Agent;
  let ta: Agent;
  let assignmentId: number;
  let autogradeTypeId: number;
  let fileTypeId: number;
  let configId: number;
  let otherTeacherConfigId: number;
  let defaultConfigId: number;
  let stepId: number;

  const stamp = Date.now();
  const password = 'e2ePassword123';
  const emails = {
    admin: `cfg.admin.${stamp}@test.local`,
    teacher: `cfg.teacher.${stamp}@test.local`,
    otherTeacher: `cfg.other.${stamp}@test.local`,
    student: `cfg.student.${stamp}@test.local`,
    ta: `cfg.ta.${stamp}@test.local`,
  };

  const validConfig = {
    name: 'Node tests, 5 minutes',
    description: 'For the gate labs',
    image: 'node:20-bullseye',
    networkAccess: 'NONE',
    timeoutSeconds: 300,
    memoryMb: 1024,
    inputFilePath: './config//input.json',
    outputFilePath: 'results/result.json',
    reportFilePath: 'results/report.txt',
    studentDir: 'submission',
    graderDir: 'grader',
    textAnswerFileName: 'answer.md',
    command: 'bash grader/run.sh',
    workingDir: '.',
    unwrapSingleFolder: false,
  };

  const csrf = async (agent: Agent) =>
    (await agent.get('/api/auth/csrf-token').expect(200)).body.token as string;

  const login = async (email: string) => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/api/auth/login').send({ email, password }).expect(201);
    // The agent attaches cookies when a request is created, so set the CSRF cookie now
    await csrf(agent);
    return agent;
  };

  // Returns a plain object: a supertest request is thenable, so returning one from an
  // async function would send it before `.expect()` could be attached
  const send = async (
    agent: Agent,
    method: 'post' | 'patch' | 'delete',
    url: string,
    body?: object,
  ) => {
    const token = await csrf(agent);
    return {
      expect: (status: number) => {
        const req = agent[method](url).set('X-CSRF-Token', token);
        return (body ? req.send(body) : req).expect(status);
      },
    };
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
    const users = {
      admin: em.create(User, {
        email: emails.admin,
        firstName: 'Test',
        lastName: 'User',
        hashedPassword: hashed,
        roles: [Role.PLATFORM_ADMIN],
      }),
      teacher: em.create(User, {
        email: emails.teacher,
        firstName: 'Test',
        lastName: 'User',
        hashedPassword: hashed,
        roles: [Role.TEACHER],
      }),
      otherTeacher: em.create(User, {
        email: emails.otherTeacher,
        firstName: 'Test',
        lastName: 'User',
        hashedPassword: hashed,
        roles: [Role.TEACHER],
      }),
      student: em.create(User, {
        email: emails.student,
        firstName: 'Test',
        lastName: 'User',
        hashedPassword: hashed,
        roles: [Role.STUDENT],
      }),
      ta: em.create(User, {
        email: emails.ta,
        firstName: 'Test',
        lastName: 'User',
        hashedPassword: hashed,
        roles: [Role.STUDENT],
      }),
    };
    const course = em.create(Course, {
      title: 'Config Course',
      sequence_number: 1,
      semester: Semester.Fall,
      year: 2026,
      teacher: users.teacher,
    });
    const autograde = em.create(GradingType, {
      type: GradingTypeEnum.AUTOGRADE,
    });
    const fileType = em.create(SubmissionType, {
      type: SubmissionTypeEnum.FileUpload,
    });
    em.persist([...Object.values(users), course, autograde, fileType]);
    await em.flush();
    const assignment = em.create(Assignment, {
      title: 'Config Assignment',
      course,
      visableToStudents: true,
      stepProgressionMode: StepProgressionModeEnum.FREE,
    });
    em.persist(assignment);
    await em.flush();
    assignmentId = assignment.id;
    autogradeTypeId = autograde.id;
    fileTypeId = fileType.id;

    admin = await login(emails.admin);
    teacher = await login(emails.teacher);
    otherTeacher = await login(emails.otherTeacher);
    student = await login(emails.student);
    ta = await login(emails.ta);

    for (const [user, role] of [
      [users.student, CourseMembershipRole.STUDENT],
      [users.ta, CourseMembershipRole.TEACHING_ASSISTANT],
    ] as const) {
      await (
        await send(teacher, 'post', `/api/courses/${course.id}/member`, {
          userId: user.id,
          role,
        })
      ).expect(201);
    }
  });

  afterAll(async () => {
    await app.get(GradingQueueService).queue.obliterate({ force: true });
    await orm.close(true);
    await app.close();
  });

  it('creates the app default on first use, matching how grading worked before', async () => {
    const res = await teacher.get('/api/grader-configs').expect(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({
      isSystemDefault: true,
      canEdit: false,
      usageCount: 0,
      ...BUILT_IN_GRADER_CONFIG,
      description: BUILT_IN_GRADER_CONFIG.description,
    });
    defaultConfigId = res.body[0].id;
  });

  it('is only for teachers: TAs and students get 403', async () => {
    await ta.get('/api/grader-configs').expect(403);
    await student.get('/api/grader-configs').expect(403);
    await (
      await send(ta, 'post', '/api/grader-configs', validConfig)
    ).expect(403);
    await ta.get('/api/grader-configs/limits').expect(403);
  });

  it('creates a config owned by the teacher, with normalized paths', async () => {
    const res = await (
      await send(teacher, 'post', '/api/grader-configs', validConfig)
    ).expect(201);
    expect(res.body).toMatchObject({
      name: validConfig.name,
      isSystemDefault: false,
      canEdit: true,
      inputFilePath: 'config/input.json',
      outputFilePath: 'results/result.json',
      studentDir: 'submission',
    });
    configId = res.body.id;

    const list = await teacher.get('/api/grader-configs').expect(200);
    expect(list.body.map((c: { id: number }) => c.id)).toEqual([
      defaultConfigId,
      configId,
    ]);
  });

  it.each([
    [{ outputFilePath: 'submission/result.json' }, 'inside the student folder'],
    [{ inputFilePath: '../etc/input.json' }, 'to leave the workspace'],
    [{ outputFilePath: '/workspace/out.json' }, 'relative path'],
    [{ graderDir: 'submission/grader' }, 'inside each other'],
    [{ outputFilePath: 'config/input.json' }, "can't be the same file"],
    [{ textAnswerFileName: 'nested/answer.txt' }, 'plain file name'],
    [{ timeoutSeconds: 601 }, 'platform maximum'],
    [{ memoryMb: 4096 }, 'platform maximum'],
  ])('rejects invalid config %j', async (patch, message) => {
    const res = await (
      await send(teacher, 'post', '/api/grader-configs', {
        ...validConfig,
        ...patch,
      })
    ).expect(400);
    expect(JSON.stringify(res.body.message)).toContain(message);
  });

  it('only accepts approved images and known network options', async () => {
    await (
      await send(teacher, 'post', '/api/grader-configs', {
        ...validConfig,
        image: 'python:3.12',
      })
    ).expect(400);
    const ubuntu = await (
      await send(teacher, 'post', '/api/grader-configs', {
        ...validConfig,
        name: 'Ubuntu config',
        image: 'ubuntu:24.04',
      })
    ).expect(201);
    expect(ubuntu.body.image).toBe('ubuntu:24.04');
    await (
      await send(teacher, 'post', '/api/grader-configs', {
        ...validConfig,
        networkAccess: 'SOME',
      })
    ).expect(400);
  });

  it("keeps teachers out of each other's configs", async () => {
    const res = await (
      await send(otherTeacher, 'post', '/api/grader-configs', {
        ...validConfig,
        name: 'Other teacher config',
      })
    ).expect(201);
    otherTeacherConfigId = res.body.id;

    const list = await otherTeacher.get('/api/grader-configs').expect(200);
    expect(list.body.map((c: { id: number }) => c.id)).not.toContain(configId);
    await otherTeacher.get(`/api/grader-configs/${configId}`).expect(404);
    await (
      await send(otherTeacher, 'patch', `/api/grader-configs/${configId}`, {
        name: 'Hijacked',
      })
    ).expect(404);
    await (
      await send(otherTeacher, 'delete', `/api/grader-configs/${configId}`)
    ).expect(404);
  });

  it('lets only platform admins change the app default', async () => {
    await (
      await send(teacher, 'patch', `/api/grader-configs/${defaultConfigId}`, {
        timeoutSeconds: 100,
      })
    ).expect(403);

    const res = await (
      await send(admin, 'patch', `/api/grader-configs/${defaultConfigId}`, {
        timeoutSeconds: 250,
      })
    ).expect(200);
    expect(res.body.timeoutSeconds).toBe(250);

    await (
      await send(admin, 'patch', `/api/grader-configs/${defaultConfigId}`, {
        timeoutSeconds: BUILT_IN_GRADER_CONFIG.timeoutSeconds,
      })
    ).expect(200);
    await (
      await send(admin, 'delete', `/api/grader-configs/${defaultConfigId}`)
    ).expect(409);
  });

  it('lets only platform admins change the caps, and enforces them', async () => {
    await (
      await send(teacher, 'patch', '/api/grader-configs/limits', {
        maxGraderMemoryMb: 8192,
      })
    ).expect(403);

    const res = await (
      await send(admin, 'patch', '/api/grader-configs/limits', {
        maxGraderMemoryMb: 256,
      })
    ).expect(200);
    expect(res.body).toMatchObject({
      maxGraderMemoryMb: 256,
      approvedImages: expect.arrayContaining([
        'node:20-bullseye',
        'ubuntu:24.04',
      ]),
    });
    expect(res.body.images[0]).toMatchObject({
      image: 'node:20-bullseye',
      name: expect.any(String),
      environment: expect.any(String),
      included: expect.arrayContaining(['Node.js 20']),
    });

    const tooBig = await (
      await send(teacher, 'post', '/api/grader-configs', validConfig)
    ).expect(400);
    expect(JSON.stringify(tooBig.body.message)).toContain('256 MB');

    await (
      await send(admin, 'patch', '/api/grader-configs/limits', {
        maxGraderMemoryMb: 2048,
      })
    ).expect(200);
  });

  it('holds runs to the caps even when a saved config asks for more', async () => {
    const em = orm.em.fork();
    const settings = await getPlatformSettings(em);
    const defaultConfig = await getSystemDefaultConfig(em);
    em.assign(settings, { maxGraderTimeoutSeconds: 60 });
    await em.flush();

    const step = em.create(Step, {
      points: 5,
      order: 99,
      assignment: assignmentId,
      gradingType: autogradeTypeId,
      submissionType: fileTypeId,
      completionCriterion: StepCompletionCriterionEnum.FULL_POINTS,
      graderConfig: null,
    });
    await em.persist(step).flush();

    const resolved = await resolveConfigForStep(orm.em.fork(), step.id);
    expect(resolved).toMatchObject({
      configId: defaultConfig.id,
      timeoutSeconds: 60,
      requestedTimeoutSeconds: BUILT_IN_GRADER_CONFIG.timeoutSeconds,
    });

    em.assign(settings, { maxGraderTimeoutSeconds: 600 });
    await em.remove(step).flush();
  });

  it("links a step to the teacher's config, and refuses someone else's", async () => {
    const res = await teacher
      .post('/api/steps')
      .set('X-CSRF-Token', await csrf(teacher))
      .field('assignment_id', assignmentId)
      .field('title', 'Configured step')
      .field('points', '10')
      .field('order', '1')
      .field('grading_type_id', autogradeTypeId)
      .field('submission_type_id', fileTypeId)
      .field('grader_config_id', String(configId))
      .attach('file', path.join(__dirname, 'testingZips/basic-grader.zip'))
      .expect(201);
    stepId = res.body.id;
    expect(res.body.graderConfig).toBe(configId);

    const refused = await teacher
      .patch(`/api/steps/${stepId}`)
      .set('X-CSRF-Token', await csrf(teacher))
      .field('grader_config_id', String(otherTeacherConfigId))
      .expect(400);
    expect(JSON.stringify(refused.body.message)).toContain(
      "course teacher's own",
    );

    // Picking the default explicitly is stored as "no config of its own"
    const toDefault = await teacher
      .patch(`/api/steps/${stepId}`)
      .set('X-CSRF-Token', await csrf(teacher))
      .field('grader_config_id', String(defaultConfigId))
      .expect(200);
    expect(toDefault.body.graderConfig).toBeNull();

    const back = await teacher
      .patch(`/api/steps/${stepId}`)
      .set('X-CSRF-Token', await csrf(teacher))
      .field('grader_config_id', String(configId))
      .expect(200);
    expect(back.body.graderConfig).toBe(configId);
  });

  it('reports which steps use a config and blocks deleting it', async () => {
    const usage = await teacher
      .get(`/api/grader-configs/${configId}/usage`)
      .expect(200);
    expect(usage.body).toMatchObject({
      page: 1,
      total: 1,
      totalPages: 1,
      items: [{ stepId, stepOrder: 1, assignmentId }],
    });
    const past = await teacher
      .get(`/api/grader-configs/${configId}/usage?page=2&pageSize=1`)
      .expect(200);
    expect(past.body).toMatchObject({ page: 2, items: [] });

    const list = await teacher.get('/api/grader-configs').expect(200);
    const own = list.body.find((c: { id: number }) => c.id === configId);
    expect(own.usageCount).toBe(1);

    const blocked = await (
      await send(teacher, 'delete', `/api/grader-configs/${configId}`)
    ).expect(409);
    expect(blocked.body.message).toContain('used by 1 step');
  });

  it('copies the default into a new config the teacher owns', async () => {
    const res = await (
      await send(
        teacher,
        'post',
        `/api/grader-configs/${defaultConfigId}/duplicate`,
      )
    ).expect(201);
    expect(res.body).toMatchObject({
      name: 'Copy of App default',
      isSystemDefault: false,
      canEdit: true,
      outputFilePath: BUILT_IN_GRADER_CONFIG.outputFilePath,
    });
    await (
      await send(teacher, 'delete', `/api/grader-configs/${res.body.id}`)
    ).expect(204);
  });

  describe('notes, export and import', () => {
    const notes =
      'Step build command: npm ci\nUpload grader.zip with tests/ at the top level';

    it('saves notes and keeps them in an export that imports back as a new config', async () => {
      const created = await (
        await send(teacher, 'post', '/api/grader-configs', {
          ...validConfig,
          name: 'Exported',
          notes: `  ${notes}  `,
          setupCommand: 'pip install pytest',
        })
      ).expect(201);
      expect(created.body.notes).toBe(notes);

      const exported = await teacher
        .get(`/api/grader-configs/${created.body.id}/export`)
        .expect(200);
      expect(exported.body).toMatchObject({
        format: 'stepladder-grader-config',
        version: 1,
        config: {
          name: 'Exported',
          notes,
          setupCommand: 'pip install pytest',
          inputFilePath: 'config/input.json',
        },
      });
      expect(typeof exported.body.exportedAt).toBe('string');
      // Nothing about the owner or the database row goes into the file
      expect(exported.body.config).not.toHaveProperty('id');
      expect(exported.body.config).not.toHaveProperty('canEdit');

      const imported = await (
        await send(
          otherTeacher,
          'post',
          '/api/grader-configs/import',
          exported.body,
        )
      ).expect(201);
      expect(imported.body).toMatchObject({
        name: 'Exported',
        notes,
        setupCommand: 'pip install pytest',
        canEdit: true,
        isSystemDefault: false,
      });
      expect(imported.body.id).not.toBe(created.body.id);
    });

    it('exports the app default, but only configs the user can see', async () => {
      const res = await teacher
        .get(`/api/grader-configs/${defaultConfigId}/export`)
        .expect(200);
      expect(res.body.config.name).toBe('App default');
      await teacher
        .get(`/api/grader-configs/${otherTeacherConfigId}/export`)
        .expect(404);
      await student.get(`/api/grader-configs/${configId}/export`).expect(403);
    });

    it('refuses files that are not valid configs, saying why', async () => {
      const file = {
        format: 'stepladder-grader-config',
        version: 1,
        config: { ...validConfig, name: 'Imported' },
      };
      const cases: [object, string][] = [
        [{ ...file, format: 'something-else' }, 'Format must be'],
        [{ ...file, version: 2 }, 'Version must be 1'],
        [{ format: file.format, version: 1 }, 'Config must be an object'],
        [
          { ...file, config: { ...file.config, sneaky: true } },
          'Unexpected field',
        ],
        [
          { ...file, config: { ...file.config, studentDir: '../escape' } },
          'Student folder can',
        ],
        [
          { ...file, config: { ...file.config, timeoutSeconds: 999999 } },
          'platform maximum',
        ],
        [
          { ...file, config: { ...file.config, image: 'ubuntu:latest' } },
          'Image must be one of',
        ],
      ];
      for (const [body, message] of cases) {
        const res = await (
          await send(teacher, 'post', '/api/grader-configs/import', body)
        ).expect(400);
        expect(JSON.stringify(res.body.message)).toContain(message);
      }
    });

    it('only lets teachers import', async () => {
      const res = await (
        await send(student, 'post', '/api/grader-configs/import', {
          format: 'stepladder-grader-config',
          version: 1,
          config: validConfig,
        })
      ).expect(403);
      expect(res.body.message).toContain('Only teachers');
    });
  });

  it('shows the run config snapshot to the teacher but not to TAs', async () => {
    const submissionRes = await student
      .post('/api/submissions')
      .set('X-CSRF-Token', await csrf(student))
      .field('step_id', stepId)
      .attach('file', path.join(__dirname, 'testingZips/submission.zip'))
      .expect(201);

    const em = orm.em.fork();
    const run = await em.findOneOrFail(GradingRun, {
      submission: submissionRes.body.id,
    });
    // What the worker stores when the run starts
    em.assign(run, {
      configSnapshot: await resolveConfigForStep(orm.em.fork(), stepId),
    });
    await em.flush();

    const asTeacher = await teacher
      .get(`/api/grading-runs/${run.id}`)
      .expect(200);
    expect(asTeacher.body.configSnapshot).toMatchObject({
      configId,
      name: validConfig.name,
      outputFilePath: 'results/result.json',
    });

    const asTa = await ta.get(`/api/grading-runs/${run.id}`).expect(200);
    expect(asTa.body.configSnapshot).toBeNull();
  });

  it('lets only staff re-run grading; students only grade by submitting', async () => {
    const em = orm.em.fork();
    const submission = await em.findOneOrFail(Submission, {
      solution: { step: stepId },
    });
    em.assign(submission, { status: GradingStatusEnum.ERROR });
    await em.flush();
    await passGraderCheck(orm.em.fork(), stepId);

    await (
      await send(student, 'post', `/api/submissions/${submission.id}/regrade`)
    ).expect(403);
    await (
      await send(student, 'post', '/api/grading-runs/rerun-latest', { stepId })
    ).expect(403);
    await (
      await send(ta, 'post', `/api/submissions/${submission.id}/regrade`)
    ).expect(201);
  });
});
