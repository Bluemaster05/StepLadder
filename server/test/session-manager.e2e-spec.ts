import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { getJobTempDir } from '../src/common/functions/storagePaths';
import { EventEmitter } from 'events';
import { PassThrough } from 'stream';
import type { Mock } from 'vitest';
import type { WebSocket } from 'ws';
import { EntityManager } from '@mikro-orm/postgresql';
import { createTestApp, type TestApp } from './helpers/app';
import { csrf, loginAs } from './helpers/auth';
import { seedUser } from './helpers/factories';
import { Role } from '../src/users/enums/role.enum';
import { User } from '../src/users/entities/user.entity';
import { Lab } from '../src/labs/entities/lab.entity';
import { LabRun } from '../src/labs/entities/lab-run.entity';
import { LabSample } from '../src/labs/entities/lab-sample.entity';
import { SandboxSession } from '../src/labs/entities/sandbox-session.entity';
import {
  SANDBOX_IDLE_MINUTES,
  SANDBOX_SESSION_LABEL,
  SandboxSessionEndReasonEnum,
  SandboxSessionStatusEnum,
  SandboxStageEnum,
  ShellContainerEnum,
} from '../src/labs/enums/sandboxSession.enum';
import { closeLiveOutput } from '../src/labs/liveOutput';
import {
  MAX_SHELLS_PER_CONTAINER,
  SessionManager,
} from '../src/sandbox/session-manager.service';
import {
  GraderImageBuilder,
  type LayerImages,
} from '../src/grader-images/graderImageBuilder';
import { GradingError } from '../src/submissions/gradingError';
import { GradingStatusEnum } from '../src/submissions/enums/gradingStatus.enum';
import { stub } from '../src/test-utils/stub';

const GRADER_ZIP = path.join(__dirname, 'testingZips/basic-grader.zip');

const LAYERS: LayerImages = {
  platformTag: 'platform:1',
  setupTag: 'setup:1',
  graderTag: 'grader:1',
  runImage: { tag: 'grader:1', graderBaked: true },
};

const exists = (file: string) =>
  fs.access(file).then(
    () => true,
    () => false,
  );

/** A container that only remembers what was asked of it. */
class FakeContainer {
  static count = 0;
  id = `container-${++FakeContainer.count}`;
  running = true;
  shells: PassThrough[] = [];
  /** What the next shells to end report. */
  exitCode: number | null = 0;
  resize = vi.fn(() => Promise.resolve());
  prepare = vi.fn(() => Promise.resolve());
  resetWorkspace = vi.fn(() => Promise.resolve());
  removeFiles = vi.fn(() => Promise.resolve());
  remove = vi.fn(() => Promise.resolve());
  isRunning = vi.fn(() => Promise.resolve(this.running));
  saveWorkspaceTar = vi.fn(() =>
    Promise.resolve({ ok: true, bytes: 5, truncated: false }),
  );
  runCommand = vi.fn(() => Promise.resolve({ exitCode: 0, timedOut: false }));
  openShell = vi.fn(() => {
    const stream = new PassThrough();
    this.shells.push(stream);
    return Promise.resolve({
      stream,
      resize: this.resize,
      exitCode: () => Promise.resolve(this.exitCode),
    });
  });
}

class FakeSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  sent: string[] = [];
  close = vi.fn();
  send(data: Buffer | string) {
    this.sent.push(data.toString());
  }
}

const h = vi.hoisted(() => ({
  start: vi.fn(),
  removeLabeled: vi.fn(),
  runInContainer: vi.fn(),
  startPair: vi.fn(),
}));

class FakePair {
  static start = h.startPair;
  student = new FakeContainer();
  grader = new FakeContainer();
  prepare = vi.fn(() => Promise.resolve());
  reset = vi.fn(() => Promise.resolve());
  remove = vi.fn(() => Promise.resolve());
}

vi.mock('../src/submissions/gradingPair', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  // Not until it's used, which is after the class above exists
  get GradingPair() {
    return FakePair;
  },
  removeUnusedGradingVolumes: () => Promise.resolve(0),
}));

vi.mock('../src/submissions/dockerRunner', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  GradingContainer: { start: h.start },
  removeLabeledContainers: h.removeLabeled,
}));
vi.mock('../src/submissions/runGrader', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  runInContainer: h.runInContainer,
}));

// The sandbox process's side of a playground shell, on the real database with fake containers
describe('SessionManager (e2e)', () => {
  let t: TestApp;
  let root: string;
  let manager: SessionManager;
  let layerImages: Mock<() => Promise<LayerImages>>;
  let containers: FakeContainer[];
  let owner: User;
  let labId: number;
  let sampleId: number;

  const fork = () => t.app.get(EntityManager).fork();
  const sessionRow = (id: number) =>
    fork().findOneOrFail(SandboxSession, { id });

  const create = async (over: Partial<SandboxSession> = {}) => {
    const em = fork();
    const session = em.create(SandboxSession, {
      owner: em.getReference(User, owner.id),
      lab: em.getReference(Lab, labId),
      sample: em.getReference(LabSample, sampleId),
      ...over,
    });
    await em.persist(session).flush();
    return session.id;
  };

  const until = async (id: number, expected: object) =>
    vi.waitFor(
      async () => expect(await sessionRow(id)).toMatchObject(expected),
      5000,
    );

  const ready = async (stage = SandboxStageEnum.WORKSPACE) => {
    const id = await create({ stage });
    manager.start(id);
    await until(id, { status: SandboxSessionStatusEnum.READY, stage });
    return id;
  };

  const attach = async (id: number, container?: ShellContainerEnum) => {
    const socket = new FakeSocket();
    await manager.attachShell(
      id,
      socket as unknown as WebSocket,
      80,
      24,
      container,
    );
    return socket;
  };

  beforeAll(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'session-e2e-'));
    vi.stubEnv('STORAGE_DIR', root);
    t = await createTestApp();
    owner = await seedUser(fork(), Role.TEACHER, 'session.owner');
    const teacher = await loginAs(t.app, owner.email);
    const token = await csrf(teacher);
    const lab = await teacher
      .post('/api/labs')
      .set('X-CSRF-Token', token)
      .send({ name: 'Sessions' })
      .expect(201);
    labId = (lab.body as { id: number }).id;
    await teacher
      .put(`/api/labs/${labId}/grader`)
      .set('X-CSRF-Token', token)
      .attach('file', GRADER_ZIP)
      .expect(200);
    const sample = await teacher
      .post(`/api/labs/${labId}/samples`)
      .set('X-CSRF-Token', token)
      .field('name', 'Text')
      .field('kind', 'TEXT')
      .field('textContent', 'hi')
      .expect(201);
    sampleId = (sample.body as { id: number }).id;
  });

  beforeEach(async () => {
    await fork().nativeDelete(SandboxSession, {});
    containers = [];
    h.start.mockReset().mockImplementation(() => {
      const container = new FakeContainer();
      containers.push(container);
      return Promise.resolve(container);
    });
    h.removeLabeled.mockReset().mockResolvedValue(0);
    h.runInContainer.mockReset().mockResolvedValue({
      score: 7,
      feedbackHtml: '<p>ok</p>',
    });
    layerImages = vi.fn(() => Promise.resolve(LAYERS));
    manager = new SessionManager(
      t.app.get(EntityManager),
      stub<GraderImageBuilder>({ layerImages }),
    );
  });

  afterEach(async () => {
    await manager.onModuleDestroy();
  });

  afterAll(async () => {
    await closeLiveOutput();
    await t.close();
    vi.unstubAllEnvs();
    await fs.rm(root, { recursive: true, force: true });
  });

  describe('starting', () => {
    it('lays the workspace out in the run image', async () => {
      const id = await ready();
      expect(h.start.mock.calls[0][2]).toEqual(LAYERS.runImage);
      expect(containers[0].prepare).toHaveBeenCalled();
      expect(await sessionRow(id)).toMatchObject({
        containerId: containers[0].id,
        setupImageTag: 'setup:1',
        buildImageTag: 'grader:1',
      });
    });

    it('ends with the reason when an image cannot be built', async () => {
      layerImages.mockRejectedValue(new GradingError('Setup command failed'));
      const id = await create();
      manager.start(id);
      await until(id, {
        status: SandboxSessionStatusEnum.ENDED,
        endReason: SandboxSessionEndReasonEnum.ERROR,
        error: 'Setup command failed',
      });
      expect(containers).toEqual([]);
    });

    it('ends when the container cannot start', async () => {
      h.start.mockRejectedValue(new GradingError('No room'));
      const id = await create();
      manager.start(id);
      await until(id, {
        status: SandboxSessionStatusEnum.ENDED,
        error: 'No room',
      });
    });

    it('does nothing for a session that already ended', async () => {
      const id = await create({ status: SandboxSessionStatusEnum.ENDED });
      manager.start(id);
      manager.start(999_999);
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(layerImages).not.toHaveBeenCalled();
    });

    it('drops a session ended while its images were building', async () => {
      const id = await create();
      const graderCopy = path.join(
        getJobTempDir(),
        `lab-session-${id}-grader.zip`,
      );
      let copied = false;
      layerImages.mockImplementation(async () => {
        copied = await exists(graderCopy);
        await fork().nativeUpdate(
          SandboxSession,
          { id },
          { status: SandboxSessionStatusEnum.ENDED },
        );
        return LAYERS;
      });
      manager.start(id);
      // Its files go once it has seen that the session ended
      await vi.waitFor(async () => {
        expect(copied).toBe(true);
        expect(await exists(graderCopy)).toBe(false);
      }, 5000);
      expect(h.start).not.toHaveBeenCalled();
      await expect(manager.exec(id, 'ls', 5)).rejects.toThrow('not running');
    });

    it('closes sessions a restart lost', async () => {
      const id = await create({ status: SandboxSessionStatusEnum.READY });
      h.removeLabeled.mockResolvedValue(2);
      await manager.onApplicationBootstrap();
      expect(await sessionRow(id)).toMatchObject({
        status: SandboxSessionStatusEnum.ENDED,
        endReason: SandboxSessionEndReasonEnum.SERVER_RESTART,
      });
    });
  });

  describe('isolated sessions', () => {
    let pairs: FakePair[];

    beforeEach(() => {
      pairs = [];
      h.startPair.mockReset().mockImplementation(() => {
        const pair = new FakePair();
        pairs.push(pair);
        return Promise.resolve(pair);
      });
    });

    const readyIsolated = async () => {
      const id = await create({ isolated: true });
      manager.start(id);
      await until(id, { status: SandboxSessionStatusEnum.READY });
      return id;
    };

    it('open terminals and run the grader in the grader container', async () => {
      const id = await readyIsolated();
      expect(h.start).not.toHaveBeenCalled();
      expect(h.startPair.mock.calls[0][0]).toMatchObject({
        graderImage: LAYERS.runImage,
        studentImage: { tag: 'setup:1', graderBaked: false },
        // Both are found again after a restart, and end by themselves
        container: {
          labels: { [SANDBOX_SESSION_LABEL]: String(id) },
          lifetimeSeconds: expect.any(Number),
        },
      });
      const [{ grader, prepare }] = pairs;
      expect(prepare).toHaveBeenCalled();
      expect(await sessionRow(id)).toMatchObject({ containerId: grader.id });
      await attach(id);
      expect(grader.openShell).toHaveBeenCalled();

      await manager.changeStage(id, SandboxStageEnum.RUN);
      await vi.waitFor(() =>
        expect(h.runInContainer.mock.calls[0]?.[0]).toBe(grader),
      );
      const { lastRun } = await sessionRow(id);
      expect(
        await fork().findOneOrFail(LabRun, { id: lastRun?.id }),
      ).toMatchObject({ isolated: true });
    });

    const student = ShellContainerEnum.STUDENT;

    it('open terminals in either container, each with its own limit', async () => {
      const id = await readyIsolated();
      const [pair] = pairs;
      for (let i = 0; i < MAX_SHELLS_PER_CONTAINER; i++) await attach(id);
      await attach(id, student);
      expect(pair.student.openShell).toHaveBeenCalledWith(
        80,
        24,
        expect.stringMatching(/^\/workspace\/./),
      );
      expect(pair.grader.openShell).toHaveBeenCalledTimes(
        MAX_SHELLS_PER_CONTAINER,
      );
      await expect(attach(id)).rejects.toThrow('Up to 3');
    });

    it('have no student terminal before the workspace step, or with one container', async () => {
      const id = await create({
        isolated: true,
        stage: SandboxStageEnum.SETUP,
      });
      manager.start(id);
      await until(id, { status: SandboxSessionStatusEnum.READY });
      await expect(attach(id, student)).rejects.toThrow('Workspace');
      await expect(attach(await ready(), student)).rejects.toThrow();
    });

    it('give a student terminal a new shell when a command clears the container', async () => {
      const id = await readyIsolated();
      const { student: container } = pairs[0];
      const socket = await attach(id, student);
      socket.emit(
        'message',
        Buffer.from('{"type":"resize","cols":100,"rows":30}'),
        false,
      );
      container.exitCode = 137;
      container.shells[0].destroy();
      await vi.waitFor(() => expect(socket.sent.join('')).toContain('stopped'));
      // Typed for the shell that was killed
      socket.emit('message', Buffer.from('rm -rf .\n'), true);
      await vi.waitFor(() => expect(container.shells).toHaveLength(2));
      expect(container.openShell).toHaveBeenLastCalledWith(
        100,
        30,
        expect.any(String),
      );
      expect(socket.close).not.toHaveBeenCalled();
      expect(container.shells[1].read()).toBeNull();

      // Leaving by itself ends the terminal, and makes room for another
      container.exitCode = 0;
      container.shells[1].destroy();
      await vi.waitFor(() => expect(socket.close).toHaveBeenCalled());
      for (let i = 0; i < MAX_SHELLS_PER_CONTAINER; i++) {
        await attach(id, student);
      }
    });

    it('wait for a grader run to finish before opening the new shell', async () => {
      const id = await readyIsolated();
      const { student: container } = pairs[0];
      let finish = () => {};
      h.runInContainer.mockReturnValue(
        new Promise((resolve) => (finish = () => resolve({ score: 1 }))),
      );
      await attach(id, student);
      await manager.changeStage(id, SandboxStageEnum.RUN);
      await vi.waitFor(() => expect(h.runInContainer).toHaveBeenCalled());
      container.exitCode = 137;
      container.shells[0].destroy();
      await new Promise((resolve) => setTimeout(resolve, 600));
      expect(container.shells).toHaveLength(1);
      finish();
      await vi.waitFor(() => expect(container.shells).toHaveLength(2));
    });

    it('end student terminals when their container goes away', async () => {
      const id = await readyIsolated();
      const { student: container } = pairs[0];
      const socket = await attach(id, student);
      container.exitCode = null;
      await manager.changeStage(id, SandboxStageEnum.BUILD);
      container.shells[0].destroy();
      await vi.waitFor(() => expect(socket.close).toHaveBeenCalled());
      expect(container.shells).toHaveLength(1);
    });

    it('reset and end both containers together', async () => {
      const id = await readyIsolated();
      await manager.reset(id);
      await vi.waitFor(() => expect(pairs[0].reset).toHaveBeenCalled());
      await until(id, { status: SandboxSessionStatusEnum.READY });
      expect(pairs).toHaveLength(1);
      expect(pairs[0].grader.resetWorkspace).not.toHaveBeenCalled();

      await manager.end(id, SandboxSessionEndReasonEnum.USER);
      await vi.waitFor(() => expect(pairs[0].remove).toHaveBeenCalled());
    });

    it('show the image steps in one container, without the submission', async () => {
      const id = await readyIsolated();
      await manager.changeStage(id, SandboxStageEnum.BUILD);
      await until(id, {
        status: SandboxSessionStatusEnum.READY,
        stage: SandboxStageEnum.BUILD,
      });
      expect(pairs[0].remove).toHaveBeenCalled();
      expect(h.start.mock.calls[0][0]).toMatchObject({
        studentZip: null,
        studentFile: null,
      });

      // The same image as the run's, but one container isn't enough for it
      await manager.changeStage(id, SandboxStageEnum.WORKSPACE);
      await until(id, {
        status: SandboxSessionStatusEnum.READY,
        stage: SandboxStageEnum.WORKSPACE,
      });
      expect(containers[0].remove).toHaveBeenCalled();
      expect(containers[0].resetWorkspace).not.toHaveBeenCalled();
      expect(pairs).toHaveLength(2);
    });

    it('end with the reason when the pair cannot start', async () => {
      h.startPair.mockRejectedValue(new GradingError('No room'));
      const id = await create({ isolated: true });
      manager.start(id);
      await until(id, {
        status: SandboxSessionStatusEnum.ENDED,
        error: 'No room',
      });
    });
  });

  describe('changing steps', () => {
    it('starts a fresh container from the setup image', async () => {
      const id = await ready();
      const socket = await attach(id);
      await manager.changeStage(id, SandboxStageEnum.SETUP);
      await until(id, {
        status: SandboxSessionStatusEnum.READY,
        stage: SandboxStageEnum.SETUP,
        containerId: containers[1]?.id ?? expect.any(String),
      });
      expect(h.start.mock.calls[1][2]).toEqual({
        tag: 'setup:1',
        graderBaked: false,
      });
      expect(containers[0].remove).toHaveBeenCalled();
      expect(containers[1].prepare).not.toHaveBeenCalled();
      await vi.waitFor(() =>
        expect(socket.sent).toContain(JSON.stringify({ type: 'exit' })),
      );
    });

    it('lays the workspace out again in place on reset', async () => {
      const id = await ready();
      await manager.reset(id);
      await vi.waitFor(() =>
        expect(containers[0].resetWorkspace).toHaveBeenCalled(),
      );
      await until(id, { status: SandboxSessionStatusEnum.READY });
      expect(containers).toHaveLength(1);
    });

    it('stays where it was when a reset fails', async () => {
      const id = await ready();
      containers[0].resetWorkspace.mockRejectedValue(
        new GradingError('Could not reset'),
      );
      await manager.reset(id);
      await until(id, {
        status: SandboxSessionStatusEnum.READY,
        error: 'Could not reset',
      });
    });

    it('refuses steps the settings do not have, and sessions it does not know', async () => {
      layerImages.mockResolvedValue({
        platformTag: 'platform:1',
        setupTag: null,
        graderTag: null,
        runImage: { tag: 'platform:1', graderBaked: false },
      });
      const id = await ready();
      await expect(
        manager.changeStage(id, SandboxStageEnum.SETUP),
      ).rejects.toThrow('no setup command');
      await expect(
        manager.changeStage(id, SandboxStageEnum.BUILD),
      ).rejects.toThrow('no build command');
      await expect(manager.reset(999_999)).rejects.toThrow('not running');
    });

    it('does one thing at a time', async () => {
      const id = await ready();
      let finish = () => {};
      containers[0].resetWorkspace.mockReturnValue(
        new Promise<void>((resolve) => (finish = resolve)),
      );
      await manager.reset(id);
      await expect(manager.reset(id)).rejects.toThrow('Wait for');
      await expect(
        manager.changeStage(id, SandboxStageEnum.RUN),
      ).rejects.toThrow('Wait for');
      finish();
      await until(id, { status: SandboxSessionStatusEnum.READY });
    });
  });

  describe('running the grader', () => {
    const lastRun = async (id: number) => {
      const { lastRun: ref } = await sessionRow(id);
      return ref ? fork().findOneOrFail(LabRun, { id: ref.id }) : null;
    };
    const untilRun = (id: number, expected: object) =>
      vi.waitFor(
        async () => expect(await lastRun(id)).toMatchObject(expected),
        5000,
      );

    it('records the run with checkpoints, and clears old output on a rerun', async () => {
      h.runInContainer.mockImplementation(
        async (
          container: unknown,
          input: { hooks: { afterRun: (c: unknown) => Promise<void> } },
        ) => {
          await input.hooks.afterRun(container);
          return { score: 7, feedbackHtml: '<p>ok</p>' };
        },
      );
      const id = await ready();
      await manager.changeStage(id, SandboxStageEnum.RUN);
      await untilRun(id, {
        status: GradingStatusEnum.GRADED,
        score: 7,
        checkpoints: [{ name: 'before' }, { name: 'after' }],
      });
      expect(containers[0].removeFiles).not.toHaveBeenCalled();
      const first = await lastRun(id);

      await manager.changeStage(id, SandboxStageEnum.RUN);
      await vi.waitFor(async () =>
        expect((await lastRun(id))?.id).not.toBe(first?.id),
      );
      await untilRun(id, { status: GradingStatusEnum.GRADED });
      expect(containers[0].removeFiles).toHaveBeenCalledWith(['out/out.json']);
    });

    it('lays the workspace out first from an earlier step', async () => {
      const id = await ready(SandboxStageEnum.BUILD);
      await manager.changeStage(id, SandboxStageEnum.RUN);
      await untilRun(id, { status: GradingStatusEnum.GRADED });
      expect(
        containers[0].resetWorkspace.mock.calls.length +
          (containers[1]?.prepare.mock.calls.length ?? 0),
      ).toBe(1);
    });

    it('can start at the run step', async () => {
      const id = await create({ stage: SandboxStageEnum.RUN });
      manager.start(id);
      await untilRun(id, { status: GradingStatusEnum.GRADED });
    });

    it('ends the session when the run killed its container', async () => {
      const id = await ready();
      h.runInContainer.mockImplementation(() => {
        containers[0].running = false;
        return Promise.reject(new GradingError('Took too long'));
      });
      await manager.changeStage(id, SandboxStageEnum.RUN);
      await untilRun(id, {
        status: GradingStatusEnum.ERROR,
        errorReason: 'Took too long',
      });
      await until(id, {
        status: SandboxSessionStatusEnum.ENDED,
        endReason: SandboxSessionEndReasonEnum.CONTAINER_STOPPED,
      });
    });
  });

  describe('terminals and commands', () => {
    it('passes terminal bytes both ways and resizes', async () => {
      const id = await ready();
      const socket = await attach(id);
      const [shell] = containers[0].shells;
      const typed: string[] = [];
      vi.spyOn(shell, 'write').mockImplementation((chunk: unknown) => {
        typed.push(String(chunk));
        return true;
      });
      socket.emit('message', Buffer.from('ls\n'), true);
      socket.emit('message', [Buffer.from('p'), Buffer.from('wd\n')], true);
      socket.emit(
        'message',
        Buffer.from('{"type":"resize","cols":100,"rows":30}'),
        false,
      );
      expect(typed).toEqual(['ls\n', 'pwd\n']);
      expect(containers[0].resize).toHaveBeenCalledWith(100, 30);

      shell.emit('data', Buffer.from('file.txt\n'));
      expect(socket.sent).toEqual(['file.txt\n']);
      socket.emit('close');
      expect(shell.writableEnded).toBe(true);
    });

    it('keeps keys typed before the shell opened', async () => {
      const id = await ready();
      const stream = new PassThrough();
      type Shell = Awaited<ReturnType<FakeContainer['openShell']>>;
      let open: (shell: Shell) => void = () => {};
      containers[0].openShell.mockReturnValue(
        new Promise<Shell>((resolve) => (open = resolve)),
      );
      const socket = new FakeSocket();
      const attached = manager.attachShell(
        id,
        socket as unknown as WebSocket,
        80,
        24,
      );
      socket.emit('message', Buffer.from('early'), true);
      open({
        stream,
        resize: containers[0].resize,
        exitCode: () => Promise.resolve(0),
      });
      await attached;
      // The stand-in shell echoes what it's given
      await vi.waitFor(() => expect(socket.sent).toEqual(['early']));
    });

    it('limits the terminals in a session', async () => {
      const id = await ready();
      for (let i = 0; i < MAX_SHELLS_PER_CONTAINER; i++) await attach(id);
      await expect(attach(id)).rejects.toThrow('Up to 3');
    });

    it('runs a command at the current step, within the time limit', async () => {
      const id = await ready(SandboxStageEnum.SETUP);
      await manager.exec(id, 'ls', 9999);
      expect(containers[0].runCommand).toHaveBeenCalledWith(
        'ls',
        120,
        '/',
        expect.any(Number),
      );
    });

    it('ends the session when a command ran over and killed the container', async () => {
      const id = await ready();
      containers[0].runCommand.mockImplementation(() => {
        containers[0].running = false;
        return Promise.resolve({ exitCode: 137, timedOut: true });
      });
      await manager.exec(id, 'sleep 999', 1);
      expect((await sessionRow(id)).endReason).toBe(
        SandboxSessionEndReasonEnum.CONTAINER_STOPPED,
      );
    });
  });

  describe('ending', () => {
    it('removes the container and its files', async () => {
      const id = await ready();
      await manager.end(id, SandboxSessionEndReasonEnum.USER);
      expect(containers[0].remove).toHaveBeenCalled();
      expect(await sessionRow(id)).toMatchObject({
        status: SandboxSessionStatusEnum.ENDED,
        endReason: SandboxSessionEndReasonEnum.USER,
      });
      // The files go in the background, after the session has ended
      await vi.waitFor(() =>
        expect(
          fs.access(path.join(getJobTempDir(), `lab-session-${id}`)),
        ).rejects.toThrow(),
      );
    });

    it('reaps sessions that are idle, stopped, or ended elsewhere', async () => {
      const idle = await ready();
      const stopped = await ready();
      const endedElsewhere = await ready();
      const inUse = await ready();
      await fork().nativeUpdate(
        SandboxSession,
        { id: idle },
        {
          lastActivityAt: new Date(Date.now() - SANDBOX_IDLE_MINUTES * 60_000),
        },
      );
      containers[1].running = false;
      await fork().nativeUpdate(
        SandboxSession,
        { id: endedElsewhere },
        { status: SandboxSessionStatusEnum.ENDED },
      );

      await manager.reap();
      expect((await sessionRow(idle)).endReason).toBe(
        SandboxSessionEndReasonEnum.IDLE,
      );
      expect((await sessionRow(stopped)).endReason).toBe(
        SandboxSessionEndReasonEnum.CONTAINER_STOPPED,
      );
      expect(containers[2].remove).toHaveBeenCalled();
      expect((await sessionRow(inUse)).status).toBe(
        SandboxSessionStatusEnum.READY,
      );
    });
  });
});
