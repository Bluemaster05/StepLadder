import path from 'path';
import { promises as fs } from 'fs';
import { createTestApp, type TestApp } from './helpers/app';
import { csrf, guest, loginAs, type Agent } from './helpers/auth';
import { seedUser } from './helpers/factories';
import { Role } from '../src/users/enums/role.enum';
import { Lab } from '../src/labs/entities/lab.entity';
import { LabRun } from '../src/labs/entities/lab-run.entity';
import { GradingStatusEnum } from '../src/submissions/enums/gradingStatus.enum';
import { LabRunQueueService } from '../src/labs/lab-run-queue.service';
import {
  getGradingFilesDir,
  getLabRunDir,
  getLabSamplesDir,
} from '../src/common/functions/storagePaths';
import { gzipSync } from 'zlib';
import { Worker } from 'bullmq';
import { LAB_RUNS_QUEUE } from '../src/labs/types/LabRunJobData';
import {
  getQueuePrefix,
  getRedisConnection,
} from '../src/submissions/redisConnection';
import { pack } from 'tar-stream';
import { checkpointPath } from '../src/labs/checkpoints';
import { closeLiveOutput, LiveOutputPublisher } from '../src/labs/liveOutput';
import {
  getPlatformSettings,
  getSystemDefaultConfig,
} from '../src/grader-configs/graderConfigStore';
import {
  type GraderCheck,
  graderFingerprint,
} from '../src/grader-configs/graderCheck';

const GRADER_ZIP = path.join(__dirname, 'testingZips/basic-grader.zip');
const SAMPLE_ZIP = path.join(__dirname, 'testingZips/submission.zip');

describe('LabsController (e2e)', () => {
  let t: TestApp;
  let teacher: Agent;
  let otherTeacher: Agent;
  let student: Agent;

  beforeAll(async () => {
    t = await createTestApp();
    const em = t.orm.em.fork();
    const [teacherUser, otherUser, studentUser] = await Promise.all([
      seedUser(em, Role.TEACHER, 'lab.teacher'),
      seedUser(em, Role.TEACHER, 'lab.other'),
      seedUser(em, Role.STUDENT, 'lab.student'),
    ]);
    teacher = await loginAs(t.app, teacherUser.email);
    otherTeacher = await loginAs(t.app, otherUser.email);
    student = await loginAs(t.app, studentUser.email);
  });

  afterAll(async () => {
    await closeLiveOutput();
    await t.close();
  });

  const createLab = async (agent: Agent, body: object = { name: 'My lab' }) =>
    (
      await agent
        .post('/api/labs')
        .set('X-CSRF-Token', await csrf(agent))
        .send(body)
        .expect(201)
    ).body as { id: number; settings: Record<string, unknown> };

  const addTextSample = async (labId: number, name = 'Text answer') =>
    (
      await teacher
        .post(`/api/labs/${labId}/samples`)
        .set('X-CSRF-Token', await csrf(teacher))
        .field('name', name)
        .field('kind', 'TEXT')
        .field('textContent', 'print("hi")')
        .expect(201)
    ).body as { id: number };

  describe('access', () => {
    it('is for teachers only (TAs are students with a course role)', async () => {
      await student.get('/api/labs').expect(403);
      const anon = await guest(t.app);
      await anon.get('/api/labs').expect(401);
    });

    it("hides another teacher's lab", async () => {
      const lab = await createLab(teacher);
      await otherTeacher.get(`/api/labs/${lab.id}`).expect(404);
      await otherTeacher
        .patch(`/api/labs/${lab.id}`)
        .set('X-CSRF-Token', await csrf(otherTeacher))
        .send({ name: 'Mine now' })
        .expect(404);
      const list = await otherTeacher.get('/api/labs').expect(200);
      expect(list.body.map((l: { id: number }) => l.id)).not.toContain(lab.id);
    });
  });

  describe('labs', () => {
    it('starts from the app default config', async () => {
      const lab = await createLab(teacher, { name: '  Default start  ' });
      const def = await getSystemDefaultConfig(t.orm.em.fork());
      const res = await teacher.get(`/api/labs/${lab.id}`).expect(200);
      expect(res.body).toMatchObject({
        name: 'Default start',
        hasGrader: false,
        totalPoints: 100,
        sourceConfigId: null,
        samples: [],
        settings: { image: def.image, command: def.command },
      });
    });

    it('says whether the sandbox is up to work queued runs', async () => {
      const lab = await createLab(teacher, { name: 'Sandbox check' });
      const isRunning = async () => {
        const res = await teacher.get(`/api/labs/${lab.id}`).expect(200);
        return res.body.sandboxRunning;
      };
      expect(await isRunning()).toBe(false);

      // Stand in for the sandbox process, without taking any jobs
      const worker = new Worker(LAB_RUNS_QUEUE, null, {
        connection: getRedisConnection(),
        prefix: getQueuePrefix(),
      });
      try {
        await worker.waitUntilReady();
        expect(await isRunning()).toBe(true);
      } finally {
        await worker.close();
      }
    });

    it('starts from a saved config the teacher owns', async () => {
      const config = await teacher
        .post('/api/grader-configs')
        .set('X-CSRF-Token', await csrf(teacher))
        .send({
          name: 'Python',
          image: 'python:3.12-slim-trixie',
          networkAccess: 'NONE',
          timeoutSeconds: 60,
          memoryMb: 256,
          inputFilePath: 'teachers/assignment.json',
          outputFilePath: 'out/out.json',
          studentDir: 'student',
          graderDir: 'teachers',
          textAnswerFileName: 'answer.txt',
          command: 'python3 teachers/grade.py',
          workingDir: '.',
          unwrapSingleFolder: true,
        })
        .expect(201);
      const lab = await createLab(teacher, {
        name: 'From config',
        fromConfigId: config.body.id,
      });
      const res = await teacher.get(`/api/labs/${lab.id}`).expect(200);
      expect(res.body).toMatchObject({
        sourceConfigId: config.body.id,
        sourceConfigName: 'Python',
        canUpdateSourceConfig: true,
        settings: { command: 'python3 teachers/grade.py', timeoutSeconds: 60 },
      });
      // Another teacher can't start from it
      await otherTeacher
        .post('/api/labs')
        .set('X-CSRF-Token', await csrf(otherTeacher))
        .send({ name: 'Stolen', fromConfigId: config.body.id })
        .expect(404);
    });

    it("lists the teacher's labs with their sample counts", async () => {
      const lab = await createLab(teacher, { name: 'Counted' });
      await addTextSample(lab.id, 'One');
      await addTextSample(lab.id, 'Two');
      const res = await teacher.get('/api/labs').expect(200);
      const listed = (res.body as { id: number; sampleCount: number }[]).find(
        (l) => l.id === lab.id,
      );
      expect(listed).toMatchObject({ sampleCount: 2, hasGrader: false });
    });

    it('lists the most recently opened lab first, without marking it changed', async () => {
      const older = await createLab(teacher, { name: 'Older' });
      const newer = await createLab(teacher, { name: 'Newer' });
      type Listed = { id: number; updatedAt: string };
      const list = async () =>
        (await teacher.get('/api/labs').expect(200)).body as Listed[];
      const before = await list();
      expect(before.slice(0, 2).map((l) => l.id)).toEqual([newer.id, older.id]);

      const url = `/api/labs/${older.id}/visit`;
      await otherTeacher
        .post(url)
        .set('X-CSRF-Token', await csrf(otherTeacher))
        .expect(404);
      await teacher
        .post(url)
        .set('X-CSRF-Token', await csrf(teacher))
        .expect(204);

      const after = await list();
      expect(after.slice(0, 2).map((l) => l.id)).toEqual([older.id, newer.id]);
      expect(after[0].updatedAt).toBe(before[1].updatedAt);
    });

    it('changes settings and normalizes paths like a saved config', async () => {
      const lab = await createLab(teacher);
      const res = await teacher
        .patch(`/api/labs/${lab.id}`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send({
          settings: {
            command: '  bash teachers/run.sh ',
            studentDir: './work/',
          },
          buildCommand: '  make ',
          totalPoints: 7,
        })
        .expect(200);
      expect(res.body).toMatchObject({
        buildCommand: 'make',
        totalPoints: 7,
        settings: { command: 'bash teachers/run.sh', studentDir: 'work' },
      });
    });

    it('refuses settings a saved config would refuse', async () => {
      const lab = await createLab(teacher);
      const res = await teacher
        .patch(`/api/labs/${lab.id}`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send({
          settings: { studentDir: '../escape', timeoutSeconds: 999999 },
        })
        .expect(400);
      expect(JSON.stringify(res.body.message)).toContain('Student folder');
      expect(JSON.stringify(res.body.message)).toContain('Time limit');
    });

    it('deletes a lab with its sample files', async () => {
      const lab = await createLab(teacher);
      const dir = getLabSamplesDir(lab.id);
      // Each test file restarts lab ids, so an earlier file may have left samples here
      const before = await fs.readdir(dir).catch(() => []);
      await teacher
        .post(`/api/labs/${lab.id}/samples`)
        .set('X-CSRF-Token', await csrf(teacher))
        .field('name', 'Zip')
        .field('kind', 'ZIP')
        .attach('file', SAMPLE_ZIP)
        .expect(201);
      expect((await fs.readdir(dir)).length).toBe(before.length + 1);
      await teacher
        .delete(`/api/labs/${lab.id}`)
        .set('X-CSRF-Token', await csrf(teacher))
        .expect(204);
      await teacher.get(`/api/labs/${lab.id}`).expect(404);
      await expect(fs.access(dir)).rejects.toThrow();
    });
  });

  describe('grader and samples', () => {
    it('takes a grader zip and gives it back', async () => {
      const lab = await createLab(teacher);
      const res = await teacher
        .put(`/api/labs/${lab.id}/grader`)
        .set('X-CSRF-Token', await csrf(teacher))
        .attach('file', GRADER_ZIP)
        .expect(200);
      expect(res.body).toMatchObject({
        hasGrader: true,
        graderOriginalName: 'basic-grader.zip',
      });
      const download = await teacher
        .get(`/api/labs/${lab.id}/grader`)
        .buffer(true)
        .expect(200);
      expect(download.headers['content-type']).toBe('application/zip');
    });

    it('answers 404 for a grader that is gone from disk', async () => {
      const lab = await createLab(teacher);
      await teacher
        .put(`/api/labs/${lab.id}/grader`)
        .set('X-CSRF-Token', await csrf(teacher))
        .attach('file', GRADER_ZIP)
        .expect(200);
      const { graderFileName } = await t.orm.em
        .fork()
        .findOneOrFail(Lab, { id: lab.id });
      await fs.rm(path.join(getGradingFilesDir(), graderFileName ?? ''));
      const res = await teacher.get(`/api/labs/${lab.id}/grader`).expect(404);
      expect(res.body).toMatchObject({
        message: 'The uploaded file is no longer stored',
      });
    });

    it('refuses a grader that is not a zip', async () => {
      const lab = await createLab(teacher);
      await teacher
        .put(`/api/labs/${lab.id}/grader`)
        .set('X-CSRF-Token', await csrf(teacher))
        .attach('file', Buffer.from('nope'), 'grader.txt')
        .expect(400);
    });

    it('adds zip, file and text samples', async () => {
      const lab = await createLab(teacher);
      await teacher
        .post(`/api/labs/${lab.id}/samples`)
        .set('X-CSRF-Token', await csrf(teacher))
        .field('name', 'Zip')
        .field('kind', 'ZIP')
        .field('expectedScore', '10')
        .attach('file', SAMPLE_ZIP)
        .expect(201);
      await teacher
        .post(`/api/labs/${lab.id}/samples`)
        .set('X-CSRF-Token', await csrf(teacher))
        .field('name', 'One file')
        .field('kind', 'FILE')
        .attach('file', Buffer.from('x = 1'), '../my script.py')
        .expect(201);
      await addTextSample(lab.id);

      const res = await teacher.get(`/api/labs/${lab.id}`).expect(200);
      expect(res.body.samples).toMatchObject([
        { name: 'Zip', kind: 'ZIP', expectedScore: 10 },
        // Kept safe to place in the student folder
        { name: 'One file', kind: 'FILE', originalName: 'my_script.py' },
        { name: 'Text answer', kind: 'TEXT', textContent: 'print("hi")' },
      ]);
    });

    it('needs a file for a zip sample', async () => {
      const lab = await createLab(teacher);
      await teacher
        .post(`/api/labs/${lab.id}/samples`)
        .set('X-CSRF-Token', await csrf(teacher))
        .field('name', 'Zip')
        .field('kind', 'ZIP')
        .expect(400);
    });

    it('edits and removes a sample', async () => {
      const lab = await createLab(teacher);
      const sample = await addTextSample(lab.id);
      const res = await teacher
        .patch(`/api/labs/${lab.id}/samples/${sample.id}`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send({ name: 'Renamed', textContent: 'new', expectedScore: 3 })
        .expect(200);
      expect(res.body).toMatchObject({
        name: 'Renamed',
        textContent: 'new',
        expectedScore: 3,
      });
      await teacher
        .delete(`/api/labs/${lab.id}/samples/${sample.id}`)
        .set('X-CSRF-Token', await csrf(teacher))
        .expect(204);
      const lab2 = await teacher.get(`/api/labs/${lab.id}`).expect(200);
      expect(lab2.body.samples).toEqual([]);
    });
  });

  describe('runs', () => {
    it('needs a grader before running', async () => {
      const lab = await createLab(teacher);
      await addTextSample(lab.id);
      await teacher
        .post(`/api/labs/${lab.id}/runs`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send({})
        .expect(400);
    });

    it('queues one run per sample on the lab-runs queue', async () => {
      const lab = await createLab(teacher);
      await teacher
        .put(`/api/labs/${lab.id}/grader`)
        .set('X-CSRF-Token', await csrf(teacher))
        .attach('file', GRADER_ZIP)
        .expect(200);
      const a = await addTextSample(lab.id, 'A');
      await addTextSample(lab.id, 'B');

      const res = await teacher
        .post(`/api/labs/${lab.id}/runs`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send({})
        .expect(201);
      expect(res.body.items).toHaveLength(2);
      expect(res.body.items[0]).toMatchObject({
        status: GradingStatusEnum.QUEUED,
        sampleId: a.id,
        queuePosition: 1,
      });
      expect(res.body.items[1].queuePosition).toBe(2);

      const queue = t.app.get(LabRunQueueService).queue;
      const jobs = await queue.getJobs(['waiting']);
      const runIds = jobs.map((job) => job.data.runId);
      for (const run of res.body.items) expect(runIds).toContain(run.id);

      // The lab shows each sample's latest run
      const detail = await teacher.get(`/api/labs/${lab.id}`).expect(200);
      expect(detail.body.samples[0].latestRun.id).toBe(res.body.items[0].id);
      expect(detail.body.samples[1].latestRun.queuePosition).toBe(2);
      const second = await teacher
        .get(`/api/labs/${lab.id}/runs/${res.body.items[1].id}`)
        .expect(200);
      expect(second.body.queuePosition).toBe(2);

      // Only the samples asked for
      const one = await teacher
        .post(`/api/labs/${lab.id}/runs`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send({ sampleIds: [a.id] })
        .expect(201);
      expect(one.body.items).toHaveLength(1);
    });

    it('shows a finished run with what it found', async () => {
      const lab = await createLab(teacher);
      await teacher
        .put(`/api/labs/${lab.id}/grader`)
        .set('X-CSRF-Token', await csrf(teacher))
        .attach('file', GRADER_ZIP)
        .expect(200);
      await addTextSample(lab.id);
      const queued = await teacher
        .post(`/api/labs/${lab.id}/runs`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send({})
        .expect(201);
      const runId: number = queued.body.items[0].id;

      // Stand in for the sandbox process
      const em = t.orm.em.fork();
      const run = await em.findOneOrFail(LabRun, runId);
      const start = new Date(Date.now() - 1500);
      Object.assign(run, {
        status: GradingStatusEnum.GRADED,
        startedAt: start,
        finishedAt: new Date(start.getTime() + 1500),
        score: 9,
        feedbackHtml: '<p>ok</p>',
        stdout: 'ran',
        exitCode: 0,
      });
      await em.flush();

      const res = await teacher
        .get(`/api/labs/${lab.id}/runs/${runId}`)
        .expect(200);
      expect(res.body).toMatchObject({
        id: runId,
        labId: lab.id,
        sampleName: 'Text answer',
        status: 'GRADED',
        queuePosition: null,
        score: 9,
        durationMs: 1500,
        feedbackHtml: '<p>ok</p>',
        stdout: 'ran',
      });
      await otherTeacher.get(`/api/labs/${lab.id}/runs/${runId}`).expect(404);

      const list = await teacher.get(`/api/labs/${lab.id}/runs`).expect(200);
      expect(list.body.items[0].id).toBe(runId);
    });
  });

  describe('live output', () => {
    const queuedRun = async () => {
      const lab = await createLab(teacher);
      await teacher
        .put(`/api/labs/${lab.id}/grader`)
        .set('X-CSRF-Token', await csrf(teacher))
        .attach('file', GRADER_ZIP)
        .expect(200);
      const sample = await addTextSample(lab.id);
      const res = await teacher
        .post(`/api/labs/${lab.id}/runs`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send({ sampleIds: [sample.id] })
        .expect(201);
      const items = (res.body as { items: { id: number }[] }).items;
      return { labId: lab.id, runId: items[0].id };
    };

    it("replays a run's output, then says it's done", async () => {
      const { labId, runId } = await queuedRun();
      const publisher = new LiveOutputPublisher(runId);
      publisher.push('stdout', Buffer.from('Running test 1\n'));
      await publisher.finish();
      await t.orm.em
        .fork()
        .nativeUpdate(
          LabRun,
          { id: runId },
          { status: GradingStatusEnum.GRADED },
        );

      const res = await teacher
        .get(`/api/labs/${labId}/runs/${runId}/output/stream`)
        .expect(200)
        .expect('Content-Type', /text\/event-stream/);
      expect(res.text).toBe(
        'data: {"type":"output","stream":"stdout","text":"Running test 1\\n"}\n\n' +
          'data: {"type":"done"}\n\n',
      );
    });

    it('is done at once for a finished run with nothing streamed', async () => {
      const { labId, runId } = await queuedRun();
      await t.orm.em
        .fork()
        .nativeUpdate(
          LabRun,
          { id: runId },
          { status: GradingStatusEnum.ERROR },
        );
      const res = await teacher
        .get(`/api/labs/${labId}/runs/${runId}/output/stream`)
        .expect(200);
      expect(res.text).toBe('data: {"type":"done"}\n\n');
    });

    it("hides another teacher's run", async () => {
      const { labId, runId } = await queuedRun();
      await otherTeacher
        .get(`/api/labs/${labId}/runs/${runId}/output/stream`)
        .expect(404);
    });
  });

  describe('checkpoints', () => {
    const tarGz = async (files: Record<string, string>) => {
      const p = pack();
      const chunks: Buffer[] = [];
      p.on('data', (c: unknown) => {
        if (Buffer.isBuffer(c)) chunks.push(c);
      });
      const done = new Promise<void>((resolve) => p.on('end', () => resolve()));
      for (const [name, body] of Object.entries(files)) {
        p.entry({ name: `./${name}` }, body);
      }
      p.finalize();
      await done;
      return gzipSync(Buffer.concat(chunks));
    };

    let labId: number;
    let runId: number;

    beforeAll(async () => {
      const lab = await createLab(teacher, { name: 'Checkpoints' });
      labId = lab.id;
      await teacher
        .put(`/api/labs/${labId}/grader`)
        .set('X-CSRF-Token', await csrf(teacher))
        .attach('file', GRADER_ZIP)
        .expect(200);
      await addTextSample(labId);
      const queued = await teacher
        .post(`/api/labs/${labId}/runs`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send({})
        .expect(201);
      runId = queued.body.items[0].id;

      // Stand in for the sandbox process, which saves these during a run
      await fs.mkdir(getLabRunDir(runId), { recursive: true });
      await fs.writeFile(
        checkpointPath(runId, 'before'),
        await tarGz({ 'student/a.py': 'x = 1\n', 'teachers/run.sh': 'go' }),
      );
      await fs.writeFile(
        checkpointPath(runId, 'after'),
        await tarGz({
          'student/a.py': 'x = 2\n',
          'teachers/run.sh': 'go',
          'out/out.json': '{}',
        }),
      );
      const em = t.orm.em.fork();
      const run = await em.findOneOrFail(LabRun, runId);
      run.status = GradingStatusEnum.GRADED;
      run.checkpoints = [
        { name: 'before', bytes: 100, truncated: false },
        { name: 'after', bytes: 120, truncated: false },
      ];
      await em.flush();
    });

    it('lists the checkpoints on the run', async () => {
      const res = await teacher
        .get(`/api/labs/${labId}/runs/${runId}`)
        .expect(200);
      expect(res.body.checkpoints).toEqual([
        {
          name: 'before',
          label: 'Before the grader ran',
          bytes: 100,
          truncated: false,
        },
        {
          name: 'after',
          label: 'After the grader ran',
          bytes: 120,
          truncated: false,
        },
      ]);
    });

    it("lists a checkpoint's files", async () => {
      const res = await teacher
        .get(`/api/labs/${labId}/runs/${runId}/checkpoints/after/tree`)
        .expect(200);
      expect(res.body.incomplete).toBe(false);
      expect(res.body.entries.map((e: { path: string }) => e.path)).toEqual([
        'out/out.json',
        'student/a.py',
        'teachers/run.sh',
      ]);
    });

    it('shows one file', async () => {
      const res = await teacher
        .get(`/api/labs/${labId}/runs/${runId}/checkpoints/before/file`)
        .query({ path: 'student/a.py' })
        .expect(200);
      expect(res.body).toMatchObject({ content: 'x = 1\n', binary: false });
      await teacher
        .get(`/api/labs/${labId}/runs/${runId}/checkpoints/before/file`)
        .query({ path: 'nope' })
        .expect(404);
    });

    it('lists what the grader changed, and diffs a file', async () => {
      const res = await teacher
        .get(`/api/labs/${labId}/runs/${runId}/checkpoint-diff`)
        .expect(200);
      expect(res.body.changes).toEqual([
        { path: 'out/out.json', type: 'file', change: 'added' },
        { path: 'student/a.py', type: 'file', change: 'changed' },
      ]);
      const file = await teacher
        .get(`/api/labs/${labId}/runs/${runId}/checkpoint-diff/file`)
        .query({ path: 'student/a.py' })
        .expect(200);
      expect(file.body.patch).toContain('+x = 2');
    });

    it('downloads a checkpoint', async () => {
      const res = await teacher
        .get(`/api/labs/${labId}/runs/${runId}/checkpoints/before/download`)
        .buffer(true)
        .expect(200);
      expect(res.headers['content-type']).toBe('application/gzip');
    });

    it('404s for an unknown checkpoint or another teacher', async () => {
      await teacher
        .get(`/api/labs/${labId}/runs/${runId}/checkpoints/middle/tree`)
        .expect(404);
      await otherTeacher
        .get(`/api/labs/${labId}/runs/${runId}/checkpoints/before/tree`)
        .expect(404);
    });
  });

  describe('save as config', () => {
    it('saves the settings as a new config the lab then points at', async () => {
      const lab = await createLab(teacher);
      await teacher
        .patch(`/api/labs/${lab.id}`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send({ settings: { command: 'bash teachers/check.sh' } })
        .expect(200);
      const saved = await teacher
        .post(`/api/labs/${lab.id}/save-config`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send({ mode: 'new', name: 'From the playground' })
        .expect(201);
      const config = await teacher
        .get(`/api/grader-configs/${saved.body.configId}`)
        .expect(200);
      expect(config.body).toMatchObject({
        name: 'From the playground',
        command: 'bash teachers/check.sh',
      });

      // Later changes can go back onto it
      await teacher
        .patch(`/api/labs/${lab.id}`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send({ settings: { timeoutSeconds: 42 } })
        .expect(200);
      await teacher
        .post(`/api/labs/${lab.id}/save-config`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send({ mode: 'update' })
        .expect(201);
      const updated = await teacher
        .get(`/api/grader-configs/${saved.body.configId}`)
        .expect(200);
      expect(updated.body.timeoutSeconds).toBe(42);
    });

    it('cannot overwrite the app default', async () => {
      const def = await getSystemDefaultConfig(t.orm.em.fork());
      const lab = await createLab(teacher, {
        name: 'From default',
        fromConfigId: def.id,
      });
      const res = await teacher.get(`/api/labs/${lab.id}`).expect(200);
      expect(res.body.canUpdateSourceConfig).toBe(false);
      await teacher
        .post(`/api/labs/${lab.id}/save-config`)
        .set('X-CSRF-Token', await csrf(teacher))
        .send({ mode: 'update' })
        .expect(403);
    });
  });

  describe('isolated runs and the grader check', () => {
    const post = async (url: string, body: object, status: number) =>
      (
        await teacher
          .post(url)
          .set('X-CSRF-Token', await csrf(teacher))
          .send(body)
          .expect(status)
      ).body;
    const patch = async (url: string, body: object, status = 200) =>
      (
        await teacher
          .patch(url)
          .set('X-CSRF-Token', await csrf(teacher))
          .send(body)
          .expect(status)
      ).body;
    const row = (id: number) => t.orm.em.fork().findOneOrFail(Lab, { id });
    const uploadGrader = async (id: number) =>
      teacher
        .put(`/api/labs/${id}/grader`)
        .set('X-CSRF-Token', await csrf(teacher))
        .attach('file', GRADER_ZIP)
        .expect(200);

    /** A lab whose sample should get full credit. */
    const checkable = async () => {
      const lab = await createLab(teacher, { name: 'Checked' });
      await uploadGrader(lab.id);
      const sample = await addTextSample(lab.id);
      await patch(`/api/labs/${lab.id}/samples/${sample.id}`, {
        expectedScore: 100,
      });
      return { id: lab.id, sampleId: sample.id };
    };

    /** As the sandbox process saves it. */
    const saveCheck = async (id: number, over: Partial<GraderCheck> = {}) => {
      const lab = await row(id);
      const graderCheck: GraderCheck = {
        fingerprint: graderFingerprint('sha', lab.buildCommand, lab.settings),
        graderSha256: 'sha',
        graderFileName: lab.graderFileName ?? '',
        passed: true,
        problems: [],
        notCovered: [],
        notCoveredCount: 0,
        runId: 1,
        sampleName: 'Text answer',
        checkedAt: new Date().toISOString(),
        confirmation: null,
        ...over,
      };
      const before = lab.updatedAt;
      await t.orm.em.fork().nativeUpdate(Lab, { id }, { graderCheck });
      expect((await row(id)).updatedAt).toEqual(before);
    };
    const checkOf = async (id: number) =>
      (await teacher.get(`/api/labs/${id}`).expect(200)).body.graderCheck;

    it('marks runs as isolated only when asked', async () => {
      const lab = await checkable();
      const plain = await post(`/api/labs/${lab.id}/runs`, {}, 201);
      expect(plain.items[0]).toMatchObject({ isolated: false, isCheck: false });
      const isolated = await post(
        `/api/labs/${lab.id}/runs`,
        { isolated: true },
        201,
      );
      expect(isolated.items[0]).toMatchObject({
        isolated: true,
        isCheck: false,
      });
      await post(`/api/labs/${lab.id}/runs`, { isolated: 'yes' }, 400);
    });

    it('remembers whether the lab uses one container', async () => {
      const lab = await checkable();
      const url = `/api/labs/${lab.id}`;
      expect((await teacher.get(url).expect(200)).body).toMatchObject({
        singleContainer: false,
      });
      await patch(url, { singleContainer: true });
      expect((await teacher.get(url).expect(200)).body).toMatchObject({
        singleContainer: true,
      });
      // Other changes leave it alone
      await patch(url, { name: 'Imports student code' });
      expect((await teacher.get(url).expect(200)).body).toMatchObject({
        singleContainer: true,
      });
    });

    it('queues one check at a time', async () => {
      const lab = await checkable();
      const { items } = await post(
        `/api/labs/${lab.id}/check`,
        { sampleId: lab.sampleId },
        201,
      );
      expect(items).toEqual([
        expect.objectContaining({ isolated: true, isCheck: true }),
      ]);
      await post(`/api/labs/${lab.id}/check`, { sampleId: lab.sampleId }, 409);
    });

    it('needs a sample of this lab that should get full credit', async () => {
      const lab = await checkable();
      const url = `/api/labs/${lab.id}/check`;
      await post(url, { sampleId: 999_999 }, 404);
      await post(url, {}, 400);
      for (const expectedScore of [null, 99]) {
        await patch(`/api/labs/${lab.id}/samples/${lab.sampleId}`, {
          expectedScore,
        });
        await post(url, { sampleId: lab.sampleId }, 400);
      }
    });

    it('refuses settings that can’t be isolated, but still runs them', async () => {
      const lab = await checkable();
      const body = { sampleId: lab.sampleId };
      const max = (await getPlatformSettings(t.orm.em.fork()))
        .maxGraderMemoryMb;
      await patch(`/api/labs/${lab.id}`, { settings: { memoryMb: max } });
      const refused = await post(`/api/labs/${lab.id}/check`, body, 400);
      expect(JSON.stringify(refused)).toContain('Combined');
      await post(`/api/labs/${lab.id}/runs`, { isolated: true }, 400);
      await post(`/api/labs/${lab.id}/runs`, {}, 201);

      // A text sample says nothing about files the grader gets a copy of
      await patch(`/api/labs/${lab.id}`, {
        settings: { memoryMb: 256, shareSubmission: true },
      });
      await post(`/api/labs/${lab.id}/check`, body, 400);
    });

    it('is another teacher’s 404', async () => {
      const lab = await checkable();
      const token = await csrf(otherTeacher);
      await otherTeacher
        .post(`/api/labs/${lab.id}/check`)
        .set('X-CSRF-Token', token)
        .send({ sampleId: lab.sampleId })
        .expect(404);
      await otherTeacher
        .post(`/api/labs/${lab.id}/check/confirmation`)
        .set('X-CSRF-Token', token)
        .expect(404);
    });

    it('is only current until the grader, build command or settings change', async () => {
      const lab = await checkable();
      expect(await checkOf(lab.id)).toBeNull();
      await saveCheck(lab.id);
      expect(await checkOf(lab.id)).toMatchObject({
        passed: true,
        isCurrent: true,
      });

      const { command } = (await row(lab.id)).settings;
      await patch(`/api/labs/${lab.id}`, { settings: { command: 'x' } });
      expect(await checkOf(lab.id)).toMatchObject({ isCurrent: false });
      // Back to what was checked
      await patch(`/api/labs/${lab.id}`, { settings: { command } });
      expect(await checkOf(lab.id)).toMatchObject({ isCurrent: true });
      await patch(`/api/labs/${lab.id}`, { name: 'Renamed' });
      expect(await checkOf(lab.id)).toMatchObject({ isCurrent: true });
      await patch(`/api/labs/${lab.id}`, { buildCommand: 'npm ci' });
      expect(await checkOf(lab.id)).toMatchObject({ isCurrent: false });
      await patch(`/api/labs/${lab.id}`, { buildCommand: null });
      await uploadGrader(lab.id);
      expect(await checkOf(lab.id)).toMatchObject({ isCurrent: false });
    });

    it('takes a confirmation only for a current pass that needs one', async () => {
      const lab = await checkable();
      const url = `/api/labs/${lab.id}/check/confirmation`;
      await post(url, {}, 409);
      await saveCheck(lab.id);
      await post(url, {}, 400);
      const uncovered = { notCovered: ['main.go'], notCoveredCount: 1 };
      await saveCheck(lab.id, { ...uncovered, passed: false });
      await post(url, {}, 400);

      await saveCheck(lab.id, uncovered);
      expect(await checkOf(lab.id)).toMatchObject({ needsConfirmation: true });
      const confirmed = await post(url, {}, 200);
      expect(confirmed.graderCheck).toMatchObject({
        needsConfirmation: false,
        confirmedAt: expect.any(String),
      });
      const { graderCheck } = await row(lab.id);
      const owner = (await row(lab.id)).owner.id;
      expect(graderCheck?.confirmation?.userId).toBe(owner);

      await saveCheck(lab.id, uncovered);
      await patch(`/api/labs/${lab.id}`, { settings: { command: 'x' } });
      await post(url, {}, 409);
    });
  });
});
