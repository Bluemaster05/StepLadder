import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { EntityManager } from '@mikro-orm/postgresql';
import { createTestApp, type TestApp } from './helpers/app';
import {
  GraderImageBuilder,
  MAX_BUILD_LOG_CHARS,
  RETRY_FAILED_BUILD_AFTER_MS,
} from '../src/grader-images/graderImageBuilder';
import { GraderImageQueueService } from '../src/grader-images/graderImageQueue';
import { GraderImageWorker } from '../src/grader-images/graderImageWorker';
import { DockerStorageService } from '../src/grader-images/dockerStorage.service';
import { GraderImageBuild } from '../src/grader-images/entities/grader-image-build.entity';
import {
  GraderImageBuildStatusEnum,
  GraderImageKindEnum,
} from '../src/grader-images/enums/graderImageBuild.enum';
import { PlatformSettings } from '../src/grader-configs/entities/platform-settings.entity';
import {
  getPlatformSettings,
  type ResolvedGraderConfig,
} from '../src/grader-configs/graderConfigStore';
import { platformImageFor } from '../src/submissions/graderImages';
import { setBuildLockStore } from '../src/submissions/imageBuildLock';
import { memoryBuildLockStore } from '../src/test-utils/memoryBuildLock';
import { makeConfig } from '../src/test-utils/zipFixtures';
import {
  snapshotRow,
  StorageSnapshotKind,
} from '../src/storage/storageSnapshot';

const PLATFORM = platformImageFor('node:20-bullseye').tag;
const MB = 1024 * 1024;

interface Built {
  tag: string;
  nocache: boolean;
  dockerfile: string;
  files: string[];
}

const dockerError = (statusCode: number, message = `HTTP ${statusCode}`) =>
  Object.assign(new Error(message), { statusCode });

/** An image store in memory, with just the Docker calls the builder makes. */
class FakeDocker {
  images = new Map<string, number>();
  built: Built[] = [];
  size = 10 * MB;
  /** What the next builds print; an `error` event is a command that failed. */
  events: object[] = [{ stream: 'Step 1/2\n' }, { status: 'Pulling' }];
  buildFailure: Error | null = null;
  removeFailure: Error | null = null;
  /** How many inspects of a just-built image come back 404 first. */
  lateInspects = 0;

  getImage(tag: string) {
    return {
      inspect: () => {
        const size = this.images.get(tag);
        if (size === undefined) return Promise.reject(dockerError(404));
        if (this.built.some((b) => b.tag === tag) && this.lateInspects > 0) {
          this.lateInspects--;
          return Promise.reject(dockerError(404));
        }
        return Promise.resolve({ Size: size });
      },
      remove: () => {
        if (this.removeFailure) return Promise.reject(this.removeFailure);
        return this.images.delete(tag)
          ? Promise.resolve()
          : Promise.reject(dockerError(404));
      },
    };
  }

  async buildImage(
    source: { context: string; src: string[] },
    options: { t: string; nocache: boolean; abortSignal?: AbortSignal },
  ) {
    if (this.buildFailure) throw this.buildFailure;
    this.built.push({
      tag: options.t,
      nocache: options.nocache,
      dockerfile: await fs.readFile(
        path.join(source.context, 'Dockerfile'),
        'utf8',
      ),
      files: await fs.readdir(source.context),
    });
    if (!this.events.some((e) => 'error' in e)) {
      this.images.set(options.t, this.size);
    }
    return {};
  }

  modem = {
    followProgress: (
      _stream: unknown,
      done: (err: Error | null, output: object[]) => void,
      onEvent: (event: object) => void,
    ) => {
      for (const event of this.events) onEvent(event);
      done(null, this.events);
    },
  };

  df = () =>
    Promise.resolve({
      LayersSize: 42,
      Images: [{ Id: 'sha256:a', RepoTags: ['x:1'], Size: 42, Created: 1 }],
    });
  info = () => Promise.resolve({});
  pruneImages = () =>
    Promise.resolve({
      ImagesDeleted: [{ Deleted: 'sha256:b' }, { Untagged: 'b:1' }],
      SpaceReclaimed: 7,
    });
  pruneBuilder = () => Promise.resolve({ SpaceReclaimed: 3 });
}

const h = vi.hoisted((): { docker: unknown } => ({ docker: null }));

vi.mock('../src/submissions/dockerRunner', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getDocker: () => h.docker,
}));

// The real database and queue; only Docker is a stand-in
describe('Grader image builds (e2e)', () => {
  let t: TestApp;
  let root: string;
  let docker: FakeDocker;
  let queue: GraderImageQueueService;
  let builder: GraderImageBuilder;
  let em: EntityManager;

  const setup = (over: Partial<ResolvedGraderConfig> = {}) =>
    makeConfig({ setupCommand: 'apt-get install -y jq', ...over });
  const withBuild = (over: Partial<ResolvedGraderConfig> = {}) =>
    makeConfig({ buildCommand: 'npm ci', ...over });

  const row = (where: object = { id: { $gt: 0 } }) =>
    em.fork().findOneOrFail(GraderImageBuild, where);

  const setLimits = (limits: Partial<PlatformSettings>) =>
    em.fork().nativeUpdate(PlatformSettings, {}, limits);

  const jobs = async () =>
    (await queue.queue.getJobs(['waiting', 'prioritized'])).map((j) => j.data);

  /** Move a failed build's finish time back past the retry delay. */
  const letRetryPass = () =>
    em
      .fork()
      .nativeUpdate(
        GraderImageBuild,
        {},
        { finishedAt: new Date(Date.now() - RETRY_FAILED_BUILD_AFTER_MS - 1) },
      );

  beforeAll(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'image-builder-e2e-'));
    vi.stubEnv('STORAGE_DIR', root);
    await fs.mkdir(path.join(root, 'gradingfiles'));
    await fs.writeFile(path.join(root, 'gradingfiles', 'grader.zip'), 'zip');
    setBuildLockStore(memoryBuildLockStore());
    t = await createTestApp();
    queue = t.app.get(GraderImageQueueService);
    // Creates the settings row the limits are changed on
    await getPlatformSettings(t.app.get(EntityManager).fork());
  });

  beforeEach(async () => {
    docker = new FakeDocker();
    docker.images.set(PLATFORM, MB);
    h.docker = docker;
    em = t.app.get(EntityManager).fork();
    await em.nativeDelete(GraderImageBuild, {});
    await queue.queue.obliterate({ force: true });
    builder = new GraderImageBuilder(t.app.get(EntityManager), queue);
  });

  afterAll(async () => {
    await t.close();
    setBuildLockStore(null);
    vi.unstubAllEnvs();
    await fs.rm(root, { recursive: true, force: true });
  });

  describe('imageForRun', () => {
    it('uses the platform image when nothing needs building', async () => {
      expect(await builder.imageForRun(em, makeConfig(), 'grader.zip')).toEqual(
        { tag: PLATFORM, graderBaked: false, build: null },
      );
      expect(docker.built).toEqual([]);
    });

    it('builds the setup image once and records it', async () => {
      const image = await builder.imageForRun(em, setup(), 'grader.zip');
      expect(image.graderBaked).toBe(false);
      expect(docker.built).toHaveLength(1);
      expect(docker.built[0].dockerfile).toContain(`FROM ${PLATFORM}`);
      expect(docker.built[0].files).toEqual(['Dockerfile']);

      const saved = await row();
      expect(saved).toMatchObject({
        tag: image.tag,
        status: GraderImageBuildStatusEnum.READY,
        sizeBytes: 10 * MB,
        log: 'Step 1/2\nPulling\n',
        error: null,
      });
      expect(saved.lastUsedAt).not.toBeNull();

      await builder.imageForRun(em, setup(), 'grader.zip');
      expect(docker.built).toHaveLength(1);
    });

    it('builds a grader image on the setup image, with the zip in it', async () => {
      const image = await builder.imageForRun(
        em,
        setup({ buildCommand: 'npm ci' }),
        'grader.zip',
      );
      expect(image.graderBaked).toBe(true);
      const [base, grader] = docker.built;
      expect(grader.dockerfile).toContain(`FROM ${base.tag}`);
      expect(grader.files.sort()).toEqual([
        'Dockerfile',
        'extract.py',
        'grader.zip',
        'imports',
      ]);
    });

    it('refuses an unapproved image or a missing grading file', async () => {
      await expect(
        builder.imageForRun(em, makeConfig({ image: 'evil:1' }), 'grader.zip'),
      ).rejects.toThrow('no longer approved');
      await expect(
        builder.imageForRun(em, withBuild(), 'gone.zip'),
      ).rejects.toThrow('grading file is missing');
    });

    it("fails on the teacher's broken command without trying it again", async () => {
      docker.events = [{ stream: 'Step 2/2\n' }, { error: 'exit code 127' }];
      for (const attempt of [1, 2]) {
        await expect(
          builder.imageForRun(em, setup(), 'grader.zip'),
          `attempt ${attempt}`,
        ).rejects.toThrow('setup command failed');
      }
      expect(docker.built).toHaveLength(1);
      expect(await row()).toMatchObject({
        status: GraderImageBuildStatusEnum.FAILED,
        retryable: false,
        error: expect.stringContaining('exit code 127'),
        log: expect.stringContaining('exit code 127'),
      });

      await expect(
        builder.imageForRun(em, withBuild(), 'grader.zip'),
      ).rejects.toThrow('build command failed');
    });

    it('tries a server failure again after a wait', async () => {
      docker.buildFailure = new Error('disk full');
      await expect(
        builder.imageForRun(em, setup(), 'grader.zip'),
      ).rejects.toThrow('problem on the server');
      expect(await row()).toMatchObject({
        retryable: true,
        error: expect.stringContaining('disk full'),
      });

      // Docker is back, but the wait isn't over
      docker.buildFailure = null;
      em = em.fork();
      await expect(
        builder.imageForRun(em, setup(), 'grader.zip'),
      ).rejects.toThrow('problem on the server');

      await letRetryPass();
      em = em.fork();
      await builder.imageForRun(em, setup(), 'grader.zip');
      expect((await row()).status).toBe(GraderImageBuildStatusEnum.READY);
    });

    it('removes an image over the size limit', async () => {
      await setLimits({ maxImageMb: 5 });
      try {
        await expect(
          builder.imageForRun(em, setup(), 'grader.zip'),
        ).rejects.toThrow('setup command failed');
      } finally {
        await setLimits({ maxImageMb: 10_000 });
      }
      expect((await row()).error).toBe(
        'The image is 10 MB, over the platform limit of 5 MB',
      );
      expect([...docker.images.keys()]).toEqual([PLATFORM]);
    });

    it('stops a build that runs past the time limit', async () => {
      await setLimits({ maxBuildSeconds: 0 });
      let stopped = false;
      docker.buildImage = (_source, { abortSignal }) =>
        new Promise((_, reject) => {
          const stop = () => {
            stopped = true;
            reject(new Error('aborted'));
          };
          if (abortSignal?.aborted) stop();
          else abortSignal?.addEventListener('abort', stop);
          // Never told to stop: end anyway, so only this test fails
          setTimeout(() => reject(new Error('still building')), 2000).unref();
        });
      try {
        await expect(
          builder.imageForRun(em, setup(), 'grader.zip'),
        ).rejects.toThrow('setup command failed');
      } finally {
        await setLimits({ maxBuildSeconds: 600 });
      }
      expect(stopped).toBe(true);
      expect(await row()).toMatchObject({
        retryable: false,
        error: expect.stringContaining('took longer than 0 seconds'),
      });
    });

    it('caps the saved log and copes with a tag that shows up late', async () => {
      docker.events = [{ stream: 'x'.repeat(MAX_BUILD_LOG_CHARS + 1) }];
      docker.lateInspects = 1;
      await builder.imageForRun(em, setup(), 'grader.zip');
      const saved = await row();
      expect(saved.log).toHaveLength(MAX_BUILD_LOG_CHARS);
      expect(saved.logTruncated).toBe(true);
    });
  });

  describe('isImagePending', () => {
    it('queues a missing image, then lets the run go once it is there', async () => {
      expect(await builder.isImagePending(em, makeConfig(), 'grader.zip')).toBe(
        false,
      );
      expect(await builder.isImagePending(em, setup(), 'grader.zip')).toBe(
        true,
      );
      const { tag } = await row();
      expect(await jobs()).toEqual([{ action: 'build', tag, force: false }]);

      await builder.buildJob(em, tag, false);
      em = em.fork();
      expect(await builder.isImagePending(em, setup(), 'grader.zip')).toBe(
        false,
      );
      // Ready in the database, but someone removed it from Docker
      docker.images.delete(tag);
      expect(await builder.isImagePending(em, setup(), 'grader.zip')).toBe(
        true,
      );
    });

    it('does not wait for a build that failed for good', async () => {
      docker.events = [{ error: 'nope' }];
      await expect(
        builder.imageForRun(em, setup(), 'grader.zip'),
      ).rejects.toThrow();
      em = em.fork();
      expect(await builder.isImagePending(em, setup(), 'grader.zip')).toBe(
        false,
      );
    });
  });

  describe('layerImages', () => {
    it('gives the image each step left', async () => {
      const plain = await builder.layerImages(em, makeConfig(), 'grader.zip');
      expect(plain).toEqual({
        platformTag: PLATFORM,
        setupTag: null,
        graderTag: null,
        runImage: { tag: PLATFORM, graderBaked: false },
      });
      const full = await builder.layerImages(
        em,
        setup({ buildCommand: 'npm ci' }),
        'grader.zip',
      );
      expect(full.setupTag).toMatch(/^stepladder-setup:/);
      expect(full.runImage).toEqual({ tag: full.graderTag, graderBaked: true });
    });

    it('says which command failed', async () => {
      docker.events = [{ error: 'nope' }];
      await expect(
        builder.layerImages(em, setup(), 'grader.zip'),
      ).rejects.toThrow('The setup command failed');
      await expect(
        builder.layerImages(em, withBuild(), 'grader.zip'),
      ).rejects.toThrow('The build command failed');
      docker.buildFailure = new Error('down');
      await expect(
        builder.layerImages(em, setup({ setupCommand: 'other' }), 'grader.zip'),
      ).rejects.toThrow('problem on the server');
    });
  });

  describe('build jobs', () => {
    it('rebuilds from scratch when forced', async () => {
      const { tag } = await builder.imageForRun(em, setup(), 'grader.zip');
      await builder.buildJob(em, tag, true);
      expect(docker.built.map((b) => b.nocache)).toEqual([false, true]);
    });

    it('skips a tag with no row', async () => {
      await builder.buildJob(em, 'stepladder-setup:unknown', false);
      expect(docker.built).toEqual([]);
    });

    it("records on a grader image that its setup image couldn't be built", async () => {
      await builder.isImagePending(
        em,
        setup({ buildCommand: 'npm ci' }),
        'grader.zip',
      );
      docker.events = [{ error: 'apt failed' }];
      const grader = await row({ kind: GraderImageKindEnum.GRADER });
      await builder.buildJob(em, grader.tag, false);
      expect(await row({ id: grader.id })).toMatchObject({
        status: GraderImageBuildStatusEnum.FAILED,
        error: expect.stringContaining('The setup image it builds on failed'),
      });
    });

    it('needs the images underneath to still exist', async () => {
      const add = async (parentTag: string) => {
        const build = em.create(GraderImageBuild, {
          tag: `stepladder-build:${parentTag.replace(/\W/g, '-')}`,
          kind: GraderImageKindEnum.GRADER,
          parentTag,
          dockerfile: 'FROM x',
        });
        await em.persist(build).flush();
        return build.tag;
      };
      await expect(
        builder.buildJob(em, await add('stepladder-setup:gone'), false),
      ).rejects.toThrow('setup image is missing');
      await expect(
        builder.buildJob(em, await add('stepladder-grader-old:1'), false),
      ).rejects.toThrow('no longer approved');
      // Its parent is fine, but no zip was recorded for it
      const tag = await add(PLATFORM);
      await builder.buildJob(em, tag, false);
      expect((await row({ tag })).error).toContain('No grading file');
    });
  });

  describe('prune', () => {
    it('removes images with their rows, keeping ones in use', async () => {
      const { tag } = await builder.imageForRun(em, setup(), 'grader.zip');
      docker.removeFailure = dockerError(409);
      expect(await builder.prune(em, [tag])).toEqual({ removed: 0, kept: 1 });
      docker.removeFailure = dockerError(500);
      expect(await builder.prune(em, [tag])).toEqual({ removed: 0, kept: 1 });
      docker.removeFailure = null;
      expect(await builder.prune(em, [tag, 'already-gone:1'])).toEqual({
        removed: 2,
        kept: 0,
      });
      expect(await em.fork().count(GraderImageBuild)).toBe(0);
    });

    it('leaves an image that is being built', async () => {
      const { tag } = await builder.imageForRun(em, setup(), 'grader.zip');
      await em
        .fork()
        .nativeUpdate(
          GraderImageBuild,
          { tag },
          { status: GraderImageBuildStatusEnum.BUILDING },
        );
      expect(await builder.prune(em.fork(), [tag])).toEqual({
        removed: 0,
        kept: 1,
      });
    });
  });

  it('works through the queue, and picks up builds a restart left behind', async () => {
    await builder.isImagePending(em, setup(), 'grader.zip');
    const { tag } = await row();
    await em
      .fork()
      .nativeUpdate(
        GraderImageBuild,
        { tag },
        { status: GraderImageBuildStatusEnum.BUILDING },
      );
    await queue.queue.obliterate({ force: true });

    const worker = new GraderImageWorker(
      t.app.get(EntityManager),
      builder,
      queue,
      new DockerStorageService(),
    );
    const snapshot = async () =>
      (await snapshotRow(em.fork(), StorageSnapshotKind.DOCKER)).data;
    try {
      await worker.onApplicationBootstrap();
      worker.onModuleInit();
      await vi.waitFor(
        async () =>
          expect((await row()).status).toBe(GraderImageBuildStatusEnum.READY),
        10_000,
      );

      await queue.enqueueInventory();
      await vi.waitFor(
        async () => expect(await snapshot()).toMatchObject({ layersBytes: 42 }),
        10_000,
      );
      await queue.enqueuePruneDangling();
      await vi.waitFor(
        async () =>
          expect(await snapshot()).toMatchObject({
            lastCleanup: {
              imagesDeleted: 1,
              imageBytesReclaimed: 7,
              buildCacheBytesReclaimed: 3,
            },
          }),
        10_000,
      );
      await queue.enqueuePrune([tag]);
      await vi.waitFor(
        async () =>
          expect(await snapshot()).toMatchObject({
            lastRemoval: { removed: 1, kept: 0 },
          }),
        10_000,
      );
      expect(docker.images.has(tag)).toBe(false);
    } finally {
      await worker.onModuleDestroy();
    }
  });
});
