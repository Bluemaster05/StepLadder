import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { EntityManager } from '@mikro-orm/core';
import { createTestApp, type TestApp } from './helpers/app';
import { csrf, loginAs, type Agent } from './helpers/auth';
import {
  seedAssignment,
  seedCourse,
  seedLookupTypes,
  seedSolution,
  seedStep,
  seedSubmission,
  seedUser,
} from './helpers/factories';
import { Role } from '../src/users/enums/role.enum';
import { User } from '../src/users/entities/user.entity';
import { GradingTypeEnum } from '../src/grading-type/enums/gradingType.enum';
import { SubmissionTypeEnum } from '../src/submission-type/enums/SubmissionType.enum';
import { GradingRun } from '../src/grading-runs/entities/grading-run.entity';
import { GradingRunTriggerEnum } from '../src/grading-runs/enums/gradingRunTrigger.enum';
import { GradingStatusEnum } from '../src/submissions/enums/gradingStatus.enum';
import { platformImageFor } from '../src/submissions/graderImages';
import { Lab } from '../src/labs/entities/lab.entity';
import { LabRun } from '../src/labs/entities/lab-run.entity';
import { LabSample } from '../src/labs/entities/lab-sample.entity';
import { LabSampleKindEnum } from '../src/labs/enums/labSampleKind.enum';
import { GraderImageBuild } from '../src/grader-images/entities/grader-image-build.entity';
import { GraderImageKindEnum } from '../src/grader-images/enums/graderImageBuild.enum';
import { GraderImageQueueService } from '../src/grader-images/graderImageQueue';
import { setupRecipe } from '../src/grader-images/graderImageRecipes';
import { StorageService } from '../src/storage/storage.service';
import { StorageSnapshot } from '../src/storage/entities/storage-snapshot.entity';
import {
  type DockerImageRecord,
  type DockerSnapshot,
  saveSnapshot,
  StorageSnapshotKind,
} from '../src/storage/storageSnapshot';
import type {
  StorageImageDto,
  StorageOverviewDto,
  StorageUserDto,
} from '../src/storage/dto/storage.dto';

const PLATFORM = platformImageFor('node:20-bullseye').tag;

const image = (
  id: string,
  tags: string[],
  sizeBytes = 100,
  sharedBytes = 0,
): DockerImageRecord => ({
  id,
  tags,
  sizeBytes,
  sharedBytes,
  containers: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
});

// Real files in a storage folder of the test's own, and a Docker measurement saved the way
// the worker saves one (the worker isn't running here)
describe('Storage (e2e)', () => {
  let t: TestApp;
  let root: string;
  let admin: Agent;
  let teacher: Agent;
  let otherTeacher: Agent;
  let student: Agent;
  let teacherUser: User;
  let studentUser: User;
  let otherUser: User;
  let lab: Lab;
  let sample: LabSample;
  let courseId: number;
  let assignmentId: number;
  let setupTag: string;

  const fork = (): EntityManager => t.orm.em.fork();

  const write = async (relative: string, bytes: number) => {
    const file = path.join(root, relative);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, Buffer.alloc(bytes));
    return file;
  };

  const post = async (agent: Agent, url: string, body: object = {}) =>
    agent
      .post(url)
      .set('X-CSRF-Token', await csrf(agent))
      .send(body);

  const saveDocker = (over: Partial<DockerSnapshot> = {}) =>
    saveSnapshot(
      fork(),
      StorageSnapshotKind.DOCKER,
      {
        rootDir: '/var/lib/docker',
        disk: {
          path: '/var/lib/docker',
          freeBytes: 400,
          totalBytes: 1000,
          usedBytes: 550,
        },
        layersBytes: 900,
        images: [
          image('sha256:setup', [setupTag], 300, 100),
          image('sha256:old-setup', ['stepladder-setup:unused']),
          image('sha256:lab-build', ['stepladder-build:lab'], 50),
          image('sha256:platform', [PLATFORM]),
          image('sha256:old-platform', ['stepladder-grader-old:1']),
          image('sha256:base', ['node:20-bullseye']),
          image('sha256:redis', ['redis:7']),
          image('sha256:dangling', [], 70, 20),
        ],
        buildCache: { entries: 2, bytes: 80, reclaimableBytes: 30 },
        containers: { total: 3, stopped: 1, bytes: 12 },
        lastCleanup: null,
        lastRemoval: null,
        error: null,
        ...over,
      },
      new Date(),
    );

  const overview = async () =>
    (await admin.get('/api/admin/storage').expect(200))
      .body as StorageOverviewDto;

  const addRun = (
    em: EntityManager,
    status: GradingStatusEnum,
    minutesAgo: number,
  ) =>
    em.create(LabRun, {
      lab: em.getReference(Lab, lab.id),
      sample: em.getReference(LabSample, sample.id),
      status,
      queuedAt: new Date(Date.now() - minutesAgo * 60_000),
      imageTag: 'stepladder-build:lab',
      graderFileName: 'lab-run-grader.zip',
    });

  beforeAll(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'storage-e2e-'));
    vi.stubEnv('STORAGE_DIR', root);
    t = await createTestApp();
    const em = fork();
    const types = await seedLookupTypes(em);
    const adminUser = await seedUser(em, Role.PLATFORM_ADMIN);
    teacherUser = await seedUser(em, Role.TEACHER, 'storage.teacher', {
      firstName: 'Tess',
      lastName: 'Teacher',
    });
    otherUser = await seedUser(em, Role.TEACHER, 'storage.other');
    studentUser = await seedUser(em, Role.STUDENT);
    admin = await loginAs(t.app, adminUser.email);
    teacher = await loginAs(t.app, teacherUser.email);
    otherTeacher = await loginAs(t.app, otherUser.email);
    student = await loginAs(t.app, studentUser.email);

    const course = await seedCourse(em, teacherUser, 'Storage 101');
    courseId = course.id;
    const assignment = await seedAssignment(em, course, { title: 'Big files' });
    assignmentId = assignment.id;
    const step = await seedStep(
      em,
      assignment,
      {
        gradingType: types.grading[GradingTypeEnum.AUTOGRADE],
        submissionType: types.submission[SubmissionTypeEnum.FileUpload],
      },
      { gradingFileName: 'step-grader.zip' },
    );
    const submission = await seedSubmission(
      em,
      await seedSolution(em, studentUser, step),
      { content: 'work.zip' },
    );
    const run = em.create(GradingRun, {
      submission,
      step,
      runNumber: 1,
      trigger: GradingRunTriggerEnum.SUBMISSION,
      status: GradingStatusEnum.GRADED,
      queuedAt: new Date(),
      activityFileName: 'activity.log.gz',
      graderFileName: 'replaced-grader.zip',
    });
    await em.persist(run).flush();
    await em.getConnection().execute(
      `insert into "assignment_attachment"
        ("assignment_id", "uploaded_by_id", "kind", "file_name", "stored_name", "created_at")
        values (?, ?, 'FILE', 'Slides.pdf', 'slides.pdf', now())`,
      [assignment.id, adminUser.id],
    );

    const created = (await post(teacher, '/api/labs', { name: 'Storage lab' }))
      .body as { id: number };
    lab = await em.findOneOrFail(Lab, { id: created.id });
    lab.settings = { ...lab.settings, setupCommand: 'apt-get install -y jq' };
    lab.graderFileName = 'lab-grader.zip';
    sample = em.create(LabSample, {
      lab,
      name: 'One',
      kind: LabSampleKindEnum.TEXT,
      textContent: 'x',
    });
    await em.persist(sample).flush();

    setupTag = setupRecipe(
      platformImageFor('node:20-bullseye').tag,
      'apt-get install -y jq',
    ).tag;
  });

  afterAll(async () => {
    await t.close();
    vi.unstubAllEnvs();
    await fs.rm(root, { recursive: true, force: true });
  });

  it('is for platform admins; teachers only see their own', async () => {
    await teacher.get('/api/admin/storage').expect(403);
    await student.get('/api/storage/me').expect(403);
    await admin.get('/api/admin/storage/users/999999').expect(404);
  });

  it('is empty before anything has been measured', async () => {
    const body = await overview();
    expect(body.files).toMatchObject({
      measuredAt: null,
      refreshing: false,
      totalBytes: 0,
      disk: null,
    });
    expect(body.docker).toMatchObject({ measuredAt: null, imagesBytes: 0 });
    expect(body.images).toEqual([]);
    expect(body.owners).toEqual([]);
    expect(body.database.totalBytes).toBeGreaterThan(0);
    expect(body.database.tables.map((table) => table.name)).toContain('user');

    const mine = (await teacher.get('/api/storage/me').expect(200))
      .body as StorageUserDto;
    expect(mine).toMatchObject({ ownedBytes: 0, ownBytes: 0, labs: [] });
  });

  describe('files', () => {
    let oldRun: LabRun;
    let newestRun: LabRun;

    beforeAll(async () => {
      const em = fork();
      oldRun = addRun(em, GradingStatusEnum.GRADED, 30);
      const oldWithoutFiles = addRun(em, GradingStatusEnum.ERROR, 20);
      const stillRunning = addRun(em, GradingStatusEnum.RUNNING, 10);
      newestRun = addRun(em, GradingStatusEnum.GRADED, 1);
      em.persist([oldRun, oldWithoutFiles, stillRunning, newestRun]);
      await em.flush();

      await write('submissions/work.zip', 1000);
      await write('submissions/nobody.zip', 1);
      await write('activity-logs/activity.log.gz', 200);
      await write('activity-logs/nobody.gz', 2);
      await write('gradingfiles/step-grader.zip', 300);
      await write('gradingfiles/replaced-grader.zip', 40);
      await write('gradingfiles/lab-grader.zip', 50);
      await write('gradingfiles/lab-run-grader.zip', 60);
      await write('gradingfiles/nobody.zip', 4);
      await write(`assignment-attachments/${assignmentId}/slides.pdf`, 500);
      await write(`assignment-attachments/${assignmentId}/other.pdf`, 5);
      await write('assignment-attachments/999999/gone.pdf', 8);
      await write(`labs/${lab.id}/samples/one.txt`, 70);
      await write('labs/999999/samples/gone.txt', 16);
      await write(`labs/runs/${oldRun.id}/before.tar.gz`, 600);
      await write(`labs/runs/${newestRun.id}/before.tar.gz`, 80);
      await write('labs/runs/999999/before.tar.gz', 32);
      await write('upload-tmp/half.upload', 64);
      await write('docker-images/cached.tar', 128);
      await write('stray.txt', 256);
      await t.app.get(StorageService).measureFiles();
    });

    it('adds up each folder', async () => {
      const { files } = await overview();
      const bytes = Object.fromEntries(
        files.categories.map((c) => [c.key, c.bytes]),
      );
      expect(bytes).toEqual({
        SUBMISSIONS: 1001,
        GRADING_FILES: 454,
        LAB_SAMPLES: 86,
        LAB_RUNS: 712,
        ACTIVITY_LOGS: 202,
        ATTACHMENTS: 513,
        UPLOAD_TMP: 64,
        OTHER: 384,
      });
      expect(files.unattributedBytes).toBe(
        1 + 2 + 4 + 8 + 16 + 32 + 64 + 128 + 256,
      );
      expect(files.storageRoot).toBe(root);
      expect(files.disk?.totalBytes).toBeGreaterThan(0);
      expect(files.refreshing).toBe(false);
      expect(files.measuredAt).not.toBeNull();
    });

    it("counts a course's files as its teacher's, and uploads as the uploader's", async () => {
      const body = await overview();
      const owner = body.owners.find((o) => o.user.id === teacherUser.id);
      expect(owner?.user.name).toBe('Tess Teacher');
      expect(owner?.owned).toEqual({
        studentSubmissions: 1000,
        activityLogs: 200,
        gradingFiles: 300 + 40 + 50 + 60,
        attachments: 505,
        labSamples: 70,
        labRuns: 680,
      });
      // The student is listed for what they uploaded, but owns nothing
      const uploader = body.owners.find((o) => o.user.id === studentUser.id);
      expect(uploader).toMatchObject({ filesBytes: 0, ownBytes: 1200 });
      // Biggest first
      expect(body.owners[0].user.id).toBe(teacherUser.id);

      expect(body.courses).toEqual([
        expect.objectContaining({
          id: courseId,
          teacherName: 'Tess Teacher',
          submissionsBytes: 1000,
          activityLogsBytes: 200,
          attachmentsBytes: 505,
          gradingFilesBytes: 300,
          totalBytes: 2005,
        }),
      ]);
    });

    it('shows a teacher their own labs, courses and assignments', async () => {
      const mine = (await teacher.get('/api/storage/me').expect(200))
        .body as StorageUserDto;
      expect(mine.assignments).toEqual([
        { id: assignmentId, title: 'Big files', courseId, bytes: 2005 },
      ]);
      expect(mine.labs).toEqual([
        expect.objectContaining({
          id: lab.id,
          ownerName: 'Tess Teacher',
          samplesBytes: 70,
          runsBytes: 680,
          runs: 4,
          oldRuns: 2,
          oldRunsBytes: 600,
        }),
      ]);
      const theirs = (await otherTeacher.get('/api/storage/me').expect(200))
        .body as StorageUserDto;
      expect(theirs).toMatchObject({ labs: [], courses: [], assignments: [] });
      const byAdmin = await admin
        .get(`/api/admin/storage/users/${teacherUser.id}`)
        .expect(200);
      expect((byAdmin.body as StorageUserDto).ownedBytes).toBe(mine.ownedBytes);
    });

    it("deletes a lab's old finished runs for its owner only", async () => {
      const url = `/api/storage/labs/${lab.id}/prune-runs`;
      expect((await post(otherTeacher, url)).status).toBe(404);

      const res = await post(teacher, url);
      expect(res.status).toBe(201);
      expect(res.body).toEqual({ deletedRuns: 2 });

      // The newest and the one still running stay
      const left = await fork().find(LabRun, { lab: lab.id });
      expect(left.map((run) => run.status).sort()).toEqual([
        GradingStatusEnum.GRADED,
        GradingStatusEnum.RUNNING,
      ]);
      const runDirs = await fs.readdir(path.join(root, 'labs/runs'));
      expect(runDirs).not.toContain(String(oldRun.id));
      expect(runDirs).toContain(String(newestRun.id));

      expect((await post(admin, url)).body).toEqual({ deletedRuns: 0 });
    });
  });

  describe('Docker', () => {
    const imageOf = (body: StorageOverviewDto, id: string): StorageImageDto => {
      const found = body.images.find((i) => i.id === id);
      if (!found) throw new Error(`No image ${id}`);
      return found;
    };

    const jobs = async () => {
      const queue = t.app.get(GraderImageQueueService).queue;
      const waiting = await queue.getJobs(['waiting', 'prioritized']);
      return waiting.map((job) => job.data);
    };

    beforeEach(async () => {
      await t.app
        .get(GraderImageQueueService)
        .queue.obliterate({ force: true });
      await saveDocker();
    });

    it('says what each image is for and who uses it', async () => {
      const em = fork();
      const build = em.create(GraderImageBuild, {
        tag: 'stepladder-build:lab',
        kind: GraderImageKindEnum.GRADER,
        parentTag: setupTag,
        dockerfile: 'FROM x',
        lastUsedAt: new Date('2026-05-01T00:00:00.000Z'),
      });
      await em.persist(build).flush();

      const body = await overview();
      expect(imageOf(body, 'sha256:setup')).toMatchObject({
        kind: 'SETUP',
        purpose: 'Setup image for lab Storage lab',
        uniqueBytes: 200,
        removable: true,
        usedBy: [
          expect.objectContaining({
            type: 'LAB',
            ownerName: 'Tess Teacher',
            current: true,
          }),
        ],
      });
      expect(imageOf(body, 'sha256:old-setup').purpose).toContain(
        'Setup image nothing uses now',
      );
      // Runs used it, but the lab's settings no longer do
      expect(imageOf(body, 'sha256:lab-build')).toMatchObject({
        kind: 'GRADER',
        buildId: build.id,
        lastUsedAt: '2026-05-01T00:00:00.000Z',
        usedBy: [expect.objectContaining({ type: 'LAB', current: false })],
      });
      expect(imageOf(body, 'sha256:platform')).toMatchObject({
        kind: 'PLATFORM',
        usedBy: [expect.objectContaining({ type: 'CONFIG', ownerId: null })],
      });
      expect(imageOf(body, 'sha256:old-platform').purpose).toContain(
        'Older platform image',
      );
      expect(imageOf(body, 'sha256:base').kind).toBe('BASE');
      expect(imageOf(body, 'sha256:redis')).toMatchObject({
        kind: 'OTHER',
        removable: false,
      });
      expect(imageOf(body, 'sha256:dangling').kind).toBe('DANGLING');

      expect(body.docker).toMatchObject({
        imagesBytes: 900,
        danglingImages: 1,
        danglingBytes: 50,
        buildCacheBytes: 80,
        buildCacheReclaimableBytes: 30,
        containers: 3,
        stoppedContainers: 1,
        host: null,
        disk: { usedBytes: 550, limitedByHostPath: null },
      });
      expect(body.labs[0].imagesBytes).toBe(200 + 50);
      const owner = body.owners.find((o) => o.user.id === teacherUser.id);
      expect(owner).toMatchObject({ images: 2, imagesBytes: 250 });
    });

    it("doesn't tell teachers who else uses an image, or for what", async () => {
      const em = fork();
      const created = (
        await post(otherTeacher, '/api/labs', { name: 'Secret exam' })
      ).body as { id: number };
      const other = await em.findOneOrFail(Lab, { id: created.id });
      other.settings = {
        ...other.settings,
        setupCommand: 'apt-get install -y jq',
      };
      await em.flush();
      try {
        const setup = async (agent: Agent) =>
          (
            (await agent.get('/api/storage/me').expect(200))
              .body as StorageUserDto
          ).images.find((i) => i.id === 'sha256:setup');
        expect(await setup(teacher)).toMatchObject({
          purpose: 'Setup image for lab Storage lab',
          usedBy: [expect.objectContaining({ ownerId: teacherUser.id })],
        });
        expect(await setup(otherTeacher)).toMatchObject({
          purpose: 'Setup image for lab Secret exam',
          usedBy: [expect.objectContaining({ ownerId: otherUser.id })],
        });
        // Admins look after the server, so they see everyone
        expect(imageOf(await overview(), 'sha256:setup').usedBy).toHaveLength(
          2,
        );
      } finally {
        await em.remove(other).flush();
      }
    });

    it('knows when Docker shares a drive with the uploads', async () => {
      const { dev } = await fs.stat(root);
      const host = {
        hostname: os.hostname(),
        dev,
        path: '/var/lib/docker',
        kind: 'DATA_ROOT' as const,
        bytes: 5,
      };
      await saveDocker({ host });
      expect((await overview()).docker.host).toEqual({
        path: '/var/lib/docker',
        kind: 'DATA_ROOT',
        bytes: 5,
        sameDriveAsFiles: true,
      });
      // The same device id on another machine means nothing
      await saveDocker({ host: { ...host, hostname: 'another-machine' } });
      expect((await overview()).docker.host?.sameDriveAsFiles).toBe(false);
    });

    it('queues an image for removal and shows it as pending', async () => {
      const remove = (imageId: string) =>
        post(admin, '/api/admin/storage/images/remove', { imageId });
      expect((await remove('sha256:missing')).status).toBe(404);
      expect((await remove('sha256:redis')).status).toBe(400);
      expect(await jobs()).toEqual([]);

      expect((await remove('sha256:old-setup')).status).toBe(202);
      // Untagged images go by id
      expect((await remove('sha256:dangling')).status).toBe(202);
      expect(await jobs()).toEqual(
        expect.arrayContaining([
          { action: 'prune', tags: ['stepladder-setup:unused'] },
          { action: 'prune', tags: ['sha256:dangling'] },
        ]),
      );
      const body = await overview();
      expect(imageOf(body, 'sha256:old-setup').pendingRemoval).toBe(true);
      expect(imageOf(body, 'sha256:dangling').pendingRemoval).toBe(true);
      expect(imageOf(body, 'sha256:setup').pendingRemoval).toBe(false);
      expect(body.docker.refreshing).toBe(true);
    });

    it('queues a cleanup of dangling images', async () => {
      const res = await post(admin, '/api/admin/storage/images/prune-dangling');
      expect(res.status).toBe(202);
      expect(await jobs()).toEqual([{ action: 'prune-dangling' }]);
    });

    it('measures again on request, and stops waiting for a lost measurement', async () => {
      expect((await post(admin, '/api/admin/storage/refresh')).status).toBe(
        202,
      );
      expect(await jobs()).toEqual([{ action: 'inventory' }]);
      expect((await overview()).docker.refreshing).toBe(true);
      await vi.waitFor(async () =>
        expect((await overview()).files.refreshing).toBe(false),
      );

      // Asked for, but no worker ever answered
      await fork().nativeUpdate(
        StorageSnapshot,
        { kind: StorageSnapshotKind.DOCKER },
        { requestedAt: new Date(Date.now() - 11 * 60_000), measuredAt: null },
      );
      expect((await overview()).docker.refreshing).toBe(false);
    });
  });
});
