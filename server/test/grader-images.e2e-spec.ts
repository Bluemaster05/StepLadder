import path from 'path';
import { EntityManager } from '@mikro-orm/core';
import { createTestApp, TestApp } from './helpers/app';
import { Agent, csrf, loginAs } from './helpers/auth';
import {
  enroll,
  seedAssignment,
  seedCourse,
  seedLookupTypes,
  seedUser,
} from './helpers/factories';
import { Role } from '../src/users/enums/role.enum';
import { CourseMembershipRole } from '../src/courses/enums/course-membership-role.enum';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { Step } from '../src/steps/entities/step.entity';
import { GraderImageBuild } from '../src/grader-images/entities/grader-image-build.entity';
import {
  GraderImageBuildStatusEnum,
  GraderImageKindEnum,
} from '../src/grader-images/enums/graderImageBuild.enum';
import { GraderImageQueueService } from '../src/grader-images/graderImageQueue';
import { PruneGraderImagesJob } from '../src/jobs/definitions/pruneGraderImages.job';
import { getSystemDefaultConfig } from '../src/grader-configs/graderConfigStore';
import { User } from '../src/users/entities/user.entity';
import { GradingRun } from '../src/grading-runs/entities/grading-run.entity';
import { GradingRunTriggerEnum } from '../src/grading-runs/enums/gradingRunTrigger.enum';
import { GradingStatusEnum } from '../src/submissions/enums/gradingStatus.enum';
import { seedSolution, seedSubmission } from './helpers/factories';

const GRADER_ZIP = path.join(__dirname, 'testingZips/basic-grader.zip');

describe('Grader setup images (e2e)', () => {
  let ctx: TestApp;
  let teacher: Agent;
  let otherTeacher: Agent;
  let ta: Agent;
  let student: Agent;
  let admin: Agent;
  let assignmentId: number;
  let autogradeTypeId: number;
  let fileTypeId: number;
  let configId: number;
  let stepId: number;

  const config = {
    name: 'Python with pytest',
    image: 'node:20-bullseye',
    networkAccess: 'NONE',
    timeoutSeconds: 60,
    memoryMb: 256,
    inputFilePath: 'teachers/assignment.json',
    outputFilePath: 'out/out.json',
    studentDir: 'student',
    graderDir: 'teachers',
    textAnswerFileName: 'answer.txt',
    command: 'bash teachers/run.sh',
    workingDir: '.',
    unwrapSingleFolder: true,
    setupCommand: '  apt-get install -y python3-pytest  ',
  };

  const fork = (): EntityManager => ctx.orm.em.fork();

  const rows = () =>
    fork().find(GraderImageBuild, {}, { orderBy: { id: 'asc' } });

  const queuedTags = async () => {
    const jobs = await ctx.app
      .get(GraderImageQueueService)
      .queue.getJobs(['waiting', 'delayed', 'prioritized', 'paused']);
    return jobs
      .map((job) => job?.data)
      .filter((data) => data?.action === 'build')
      .map((data) =>
        data.action === 'build'
          ? `${data.tag}${data.force ? ' (force)' : ''}`
          : '',
      );
  };

  beforeAll(async () => {
    ctx = await createTestApp();
    const em = fork();
    const types = await seedLookupTypes(em);
    autogradeTypeId = types.grading[GradingTypeEnum.AUTOGRADE].id;
    fileTypeId = types.submission[SubmissionTypeEnum.FileUpload].id;

    const teacherUser = await seedUser(em, Role.TEACHER);
    const otherTeacherUser = await seedUser(em, Role.TEACHER, 'other-teacher');
    const taUser = await seedUser(em, Role.STUDENT, 'ta');
    const studentUser = await seedUser(em, Role.STUDENT);
    const adminUser = await seedUser(em, Role.PLATFORM_ADMIN);
    const course = await seedCourse(em, teacherUser);
    await enroll(em, course, taUser, CourseMembershipRole.TEACHING_ASSISTANT);
    await enroll(em, course, studentUser);
    assignmentId = (await seedAssignment(em, course)).id;

    teacher = await loginAs(ctx.app, teacherUser.email);
    otherTeacher = await loginAs(ctx.app, otherTeacherUser.email);
    ta = await loginAs(ctx.app, taUser.email);
    student = await loginAs(ctx.app, studentUser.email);
    admin = await loginAs(ctx.app, adminUser.email);
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await ctx.app
      .get(GraderImageQueueService)
      .queue.obliterate({ force: true });
  });

  it('saves the setup command and queues the setup image', async () => {
    const res = await teacher
      .post('/api/grader-configs')
      .set('X-CSRF-Token', await csrf(teacher))
      .send(config)
      .expect(201);
    configId = res.body.id;
    expect(res.body.setupCommand).toBe('apt-get install -y python3-pytest');
    // The build command belongs to each step, not the config
    expect(res.body).not.toHaveProperty('buildCommand');

    const builds = await teacher
      .get(`/api/grader-configs/${configId}/builds`)
      .expect(200);
    expect(builds.body).toMatchObject({
      usesSetupImages: true,
      setupImage: {
        kind: GraderImageKindEnum.SETUP,
        status: GraderImageBuildStatusEnum.QUEUED,
        queuePosition: 1,
      },
      steps: [],
    });
    expect(await queuedTags()).toEqual([builds.body.setupImage.tag]);
  });

  it('queues a grader image when a step gets a grading file and build command, and keeps the command out of step responses', async () => {
    const res = await teacher
      .post('/api/steps')
      .set('X-CSRF-Token', await csrf(teacher))
      .field('assignment_id', assignmentId)
      .field('title', 'Stack lab')
      .field('points', '10')
      .field('order', '1')
      .field('grading_type_id', autogradeTypeId)
      .field('submission_type_id', fileTypeId)
      .field('grader_config_id', String(configId))
      .field('build_command', '  npm ci  ')
      .attach('file', GRADER_ZIP)
      .expect(201);
    stepId = res.body.id;
    // Students get steps too, so the build command isn't in them
    expect(res.body).not.toHaveProperty('buildCommand');
    expect(res.body).not.toHaveProperty('gradingFileSha256');

    const step = await fork().findOneOrFail(Step, { id: stepId });
    expect(step.gradingFileSha256).toMatch(/^[0-9a-f]{64}$/);

    const builds = await teacher
      .get(`/api/grader-configs/${configId}/builds`)
      .expect(200);
    expect(builds.body).toMatchObject({ total: 1, unfinished: true });
    expect(builds.body.steps).toHaveLength(1);
    expect(builds.body.steps[0]).toMatchObject({
      stepId,
      hasGradingFile: true,
      build: {
        kind: GraderImageKindEnum.GRADER,
        status: GraderImageBuildStatusEnum.QUEUED,
        // Behind the setup image it is built on
        queuePosition: 2,
      },
    });
    const all = await rows();
    const grader = all.find((r) => r.kind === GraderImageKindEnum.GRADER);
    const setup = all.find((r) => r.kind === GraderImageKindEnum.SETUP);
    expect(grader?.parentTag).toBe(setup?.tag);
    expect(grader?.zipSha256).toBe(step.gradingFileSha256);
    expect(grader?.zipFileName).toBe(step.gradingFileName);
    expect((await queuedTags()).sort()).toEqual(
      [grader?.tag, setup?.tag].sort(),
    );
  });

  it('only makes new images for inputs that changed', async () => {
    const before = await rows();
    // Saving unchanged queues nothing new
    await teacher
      .patch(`/api/grader-configs/${configId}`)
      .set('X-CSRF-Token', await csrf(teacher))
      .send({ description: 'Just a description' })
      .expect(200);
    expect((await rows()).map((r) => r.tag)).toEqual(before.map((r) => r.tag));

    // A new build command on the step: new grader image on the same setup image
    await teacher
      .patch(`/api/steps/${stepId}`)
      .set('X-CSRF-Token', await csrf(teacher))
      .field('build_command', 'npm ci --omit=dev')
      .expect(200);
    const after = await rows();
    expect(after).toHaveLength(before.length + 1);
    const added = after[after.length - 1];
    expect(added.kind).toBe(GraderImageKindEnum.GRADER);
    expect(added.parentTag).toBe(
      before.find((r) => r.kind === GraderImageKindEnum.SETUP)?.tag,
    );
  });

  it("shows a step's image to its course teacher and admins only", async () => {
    const res = await teacher
      .get(`/api/grader-image-builds/steps/${stepId}`)
      .expect(200);
    expect(res.body).toMatchObject({
      graderConfigId: configId,
      buildCommand: 'npm ci --omit=dev',
      usesSetupImages: true,
      build: { kind: GraderImageKindEnum.GRADER },
    });
    await admin.get(`/api/grader-image-builds/steps/${stepId}`).expect(200);
    await otherTeacher
      .get(`/api/grader-image-builds/steps/${stepId}`)
      .expect(404);
    await ta.get(`/api/grader-image-builds/steps/${stepId}`).expect(403);
    await student.get(`/api/grader-image-builds/steps/${stepId}`).expect(403);
  });

  it('shows a build and its Dockerfile to teachers whose configs or steps use it', async () => {
    const current = (
      await teacher.get(`/api/grader-image-builds/steps/${stepId}`).expect(200)
    ).body.build.id as number;
    const res = await teacher
      .get(`/api/grader-image-builds/${current}`)
      .expect(200);
    expect(res.body.dockerfile).toContain('FROM stepladder-setup:');
    expect(res.body.dockerfile).toContain('npm ci --omit=dev');
    expect(res.body.log).toBeNull();
    await admin.get(`/api/grader-image-builds/${current}`).expect(200);
    await otherTeacher.get(`/api/grader-image-builds/${current}`).expect(404);
    await student.get(`/api/grader-image-builds/${current}`).expect(403);
    await teacher.get('/api/grader-image-builds/999999').expect(404);
  });

  it('keeps a replaced build visible once a run in the course used it', async () => {
    const em = fork();
    const replaced = (await rows()).find(
      (r) => r.kind === GraderImageKindEnum.GRADER,
    );
    // Replaced by the new build command, so no current step uses it
    await teacher.get(`/api/grader-image-builds/${replaced?.id}`).expect(404);

    const studentUser = await em.findOneOrFail(User, {
      roles: { $contains: [Role.STUDENT] },
    });
    const step = await em.findOneOrFail(Step, { id: stepId });
    const submission = await seedSubmission(
      em,
      await seedSolution(em, studentUser, step),
    );
    const run = em.create(GradingRun, {
      submission,
      step,
      runNumber: 1,
      trigger: GradingRunTriggerEnum.SUBMISSION,
      status: GradingStatusEnum.ERROR,
      queuedAt: new Date(),
      imageBuild: em.getReference(GraderImageBuild, replaced!.id),
    });
    await em.persist(run).flush();

    await teacher.get(`/api/grader-image-builds/${replaced?.id}`).expect(200);
    await otherTeacher
      .get(`/api/grader-image-builds/${replaced?.id}`)
      .expect(404);
  });

  it('rebuilds from scratch for the owner only', async () => {
    await otherTeacher
      .post(`/api/grader-configs/${configId}/rebuild`)
      .set('X-CSRF-Token', await csrf(otherTeacher))
      .expect(404);

    // Pretend the images were built, one of them failing
    const em = fork();
    for (const row of await em.find(GraderImageBuild, {})) {
      row.status = GraderImageBuildStatusEnum.FAILED;
      row.error = 'boom';
    }
    await em.flush();

    const res = await teacher
      .post(`/api/grader-configs/${configId}/rebuild`)
      .set('X-CSRF-Token', await csrf(teacher))
      .expect(200);
    expect(res.body.setupImage.status).toBe(GraderImageBuildStatusEnum.QUEUED);
    expect(res.body.setupImage.error).toBeNull();
    expect(res.body.steps[0].build.status).toBe(
      GraderImageBuildStatusEnum.QUEUED,
    );
    const tags = await queuedTags();
    expect(tags.length).toBeGreaterThan(0);
    expect(tags.every((tag) => tag.endsWith('(force)'))).toBe(true);
  });

  it('uses no built images for a config without setup or build commands', async () => {
    const defaultConfig = await getSystemDefaultConfig(fork());
    const res = await teacher
      .get(`/api/grader-configs/${defaultConfig.id}/builds`)
      .expect(200);
    expect(res.body).toMatchObject({
      usesSetupImages: false,
      setupImage: null,
    });
  });

  it('lets admins set the build limits', async () => {
    const res = await admin
      .patch('/api/grader-configs/limits')
      .set('X-CSRF-Token', await csrf(admin))
      .send({ maxBuildSeconds: 600, maxBuildMemoryMb: 1024, maxImageMb: 2048 })
      .expect(200);
    expect(res.body).toMatchObject({
      maxBuildSeconds: 600,
      maxBuildMemoryMb: 1024,
      maxImageMb: 2048,
    });
    await teacher
      .patch('/api/grader-configs/limits')
      .set('X-CSRF-Token', await csrf(teacher))
      .send({ maxBuildSeconds: 60 })
      .expect(403);
  });

  it('queues removal of old images nothing uses any more', async () => {
    const em = fork();
    const old = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const unused = em.create(GraderImageBuild, {
      tag: 'stepladder-setup:00000000deadbeef',
      kind: GraderImageKindEnum.SETUP,
      parentTag: 'stepladder-grader-node-20-bullseye:000000000000',
      dockerfile: 'FROM x\n',
      status: GraderImageBuildStatusEnum.READY,
      lastUsedAt: old,
    });
    await em.persist(unused).flush();
    // Images current configs and steps use stay, however old
    for (const row of await em.find(GraderImageBuild, {})) {
      row.lastUsedAt = old;
    }
    await em.flush();

    const result = await ctx.app.get(PruneGraderImagesJob).run(fork());
    expect(result.queuedForRemoval).toBeGreaterThanOrEqual(1);
    const jobs = await ctx.app
      .get(GraderImageQueueService)
      .queue.getJobs(['waiting']);
    const prune = jobs.find((job) => job?.data.action === 'prune');
    expect(prune?.data).toMatchObject({ action: 'prune' });
    const tags = prune?.data.action === 'prune' ? prune.data.tags : [];
    expect(tags).toContain(unused.tag);
    // The replaced grader image (old build command) is no longer used either
    const current = (
      await teacher.get(`/api/grader-configs/${configId}/builds`).expect(200)
    ).body;
    expect(tags).not.toContain(current.setupImage.tag);
    expect(tags).not.toContain(current.steps[0].build.tag);
  });
});
