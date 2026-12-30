import * as os from 'os';
import * as path from 'path';
import { promises as fsp } from 'fs';
import { gzipSync } from 'zlib';
import { DelayedError, type Job } from 'bullmq';
import { Logger } from '@nestjs/common';
import type { EntityManager } from '@mikro-orm/postgresql';
import {
  describe,
  it,
  expect,
  beforeAll,
  beforeEach,
  afterAll,
  afterEach,
  vi,
  type Mock,
  type MockInstance,
} from 'vitest';
import { GradingWorker } from './grading-worker.service';
import type { StepCompletionService } from './step-completion.service';
import type { GradingQueueService } from './grading-queue.service';
import type { GradingJobData } from './types/GradingJobData';
import { Submission } from './entities/submission.entity';
import { Solution } from './entities/solution.entity';
import { Assignment } from '../assignments/entities/assignment.entity';
import { User } from '../users/entities/user.entity';
import type { NotificationsService } from '../notifications/notifications.service';
import { Step } from '../steps/entities/step.entity';
import { GradingRun } from '../grading-runs/entities/grading-run.entity';
import { GradingStatusEnum } from './enums/gradingStatus.enum';
import { GradingRunPhaseEnum } from '../grading-runs/enums/gradingRunPhase.enum';
import { GradingRunTriggerEnum } from '../grading-runs/enums/gradingRunTrigger.enum';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import { NetworkAccessEnum } from '../grader-configs/enums/networkAccess.enum';
import type { ResolvedGraderConfig } from '../grader-configs/graderConfigStore';
import { BUILT_IN_GRADER_CONFIG } from '../grader-configs/graderConfigDefaults';
import {
  type GraderCheck,
  graderFingerprint,
} from '../grader-configs/graderCheck';
import { GradingError, StaleGradingJobError } from './gradingError';
import {
  type GradingContainer,
  type ContainerFile,
  type ContainerResult,
  type SavedActivityLog,
} from './dockerRunner';
import { ActivityStatusEnum, type WorkspaceSnapshot } from './activityLog';
import { removeOrphanedActivityLogs } from './activityLogFiles';
import { getJobDir, type JobFiles, prepareWorkspace } from './prepareWorkspace';
import { cleanupWorkspace } from './cleanupWorkspace';
import { resolveConfigForStep } from '../grader-configs/graderConfigStore';
import { createQueuedRun } from '../grading-runs/createQueuedRun';
import { SimilarityQueueService } from '../similarity/similarity-queue.service';
import { stub } from '../test-utils/stub';
import type { GraderImageBuilder } from '../grader-images/graderImageBuilder';
import type { EventNotificationsService } from '../notifications/event-notifications.service';

type Processor = (job: Job<GradingJobData>, token?: string) => Promise<unknown>;
type Listener = (...args: unknown[]) => void;

const h = vi.hoisted(() => {
  class FakeWorker {
    static instances: FakeWorker[] = [];
    static failNextConstruction: Error | null = null;
    readonly handlers = new Map<string, (...args: unknown[]) => void>();
    readonly close = vi.fn(async () => {});
    concurrency: number;
    constructor(
      readonly name: string,
      readonly processor: unknown,
      readonly opts: { concurrency?: number },
    ) {
      if (FakeWorker.failNextConstruction) {
        const err = FakeWorker.failNextConstruction;
        FakeWorker.failNextConstruction = null;
        throw err;
      }
      this.concurrency = opts.concurrency ?? 1;
      FakeWorker.instances.push(this);
    }
    on(event: string, handler: (...args: unknown[]) => void) {
      this.handlers.set(event, handler);
      return this;
    }
  }
  const startContainer =
    vi.fn<
      (
        files: JobFiles,
        config: ResolvedGraderConfig,
        image: object,
      ) => Promise<GradingContainer>
    >();
  const warmGraderImages = vi.fn<() => Promise<void>>(() => Promise.resolve());
  const removeStoppedContainers = vi.fn<() => Promise<number>>(() =>
    Promise.resolve(0),
  );
  // The platform image unless a test says otherwise; building images is covered elsewhere
  const imageForRun = vi.fn<
    () => Promise<{
      tag: string;
      graderBaked: boolean;
      build: { id: number } | null;
    }>
  >(() =>
    Promise.resolve({ tag: 'platform:test', graderBaked: false, build: null }),
  );
  // No image is waiting to be built unless a test says so
  const isImagePending = vi.fn(() => Promise.resolve(false));
  const layerImages = vi.fn(() =>
    Promise.resolve({
      platformTag: 'platform:test',
      setupTag: 'setup:test',
      graderTag: 'grader:test',
      runImage: { tag: 'grader:test', graderBaked: true },
    }),
  );
  const startAlone = vi.fn<
    (
      ...args: Parameters<typeof startContainer>
    ) => ReturnType<typeof startContainer>
  >(() => Promise.reject(new Error('Started one container for both')));
  interface PairInput {
    files: JobFiles;
    config: ResolvedGraderConfig;
    graderImage: object;
    studentImage: object;
  }
  const startPair = vi.fn<(input: PairInput) => Promise<object>>();
  class FakePair {
    static start = startPair;
    constructor(
      readonly grader: object,
      readonly prepare: () => Promise<void>,
      readonly remove: () => Promise<void>,
    ) {}
  }
  const removeUnusedGradingVolumes = vi.fn(() => Promise.resolve(0));
  return {
    layerImages,
    startAlone,
    startPair,
    FakePair,
    removeUnusedGradingVolumes,
    FakeWorker,
    startContainer,
    warmGraderImages,
    removeStoppedContainers,
    imageForRun,
    isImagePending,
  };
});

vi.mock('bullmq', async (importOriginal) => ({
  ...(await importOriginal<typeof import('bullmq')>()),
  Worker: h.FakeWorker,
}));

// wrap(entity).assign(data) on plain (unmanaged) entities: just copy the fields over
vi.mock('@mikro-orm/postgresql', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@mikro-orm/postgresql')>()),
  wrap: <T extends object>(entity: T) => ({
    assign: (data: Partial<T>) => Object.assign(entity, data),
  }),
}));

vi.mock('./dockerRunner', () => ({
  // Only for steps whose teacher chose one container
  GradingContainer: { start: h.startAlone },
  warmGraderImages: h.warmGraderImages,
  removeStoppedContainers: h.removeStoppedContainers,
}));
vi.mock('./gradingPair', () => ({
  GradingPair: h.FakePair,
  removeUnusedGradingVolumes: h.removeUnusedGradingVolumes,
}));
vi.mock('../grader-images/graderImageRows', () => ({
  gradingFileSha256: vi.fn(() => Promise.resolve('sha-now')),
}));
vi.mock('./prepareWorkspace', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./prepareWorkspace')>()),
  prepareWorkspace: vi.fn(),
  getJobDir: vi.fn(),
}));
vi.mock('./cleanupWorkspace', () => ({ cleanupWorkspace: vi.fn() }));
vi.mock('../grader-configs/graderConfigStore', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../grader-configs/graderConfigStore')
  >()),
  resolveConfigForStep: vi.fn(),
  getPlatformSettings: vi.fn(() =>
    Promise.resolve({
      maxBuildSeconds: 900,
      gradingConcurrency: 1,
      maxGraderMemoryMb: 2048,
    }),
  ),
  getSystemDefaultConfig: vi.fn(() => Promise.resolve(DEFAULT_CONFIG)),
}));
vi.mock('../grader-configs/concurrencySync', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../grader-configs/concurrencySync')
  >()),
  subscribeConcurrencyUpdates: vi.fn(() => ({
    close: vi.fn().mockResolvedValue(undefined),
  })),
}));
vi.mock('../grading-runs/createQueuedRun', () => ({
  createQueuedRun: vi.fn(),
}));
// Sweeping old logs is covered with the file helpers; here it only has to be started
vi.mock('./activityLogFiles', () => ({
  removeOrphanedActivityLogs: vi.fn(),
}));

const DEFAULT_CONFIG = BUILT_IN_GRADER_CONFIG;
const STEP_ID = 3;
const SUBMISSION_ID = 11;
const WORKER_ID = `${os.hostname()}:${process.pid}`;
const JOB_DIR = '/tmp/submission-11';
const MAX_OUTPUT_BYTES = 2 * 1024 * 1024;
const MAX_REPORT_BYTES = 256 * 1024;
const PREPARE_FAILED =
  'Could not prepare the grading workspace (the submission or grading file is missing or unreadable)';

const JOB_FILES: JobFiles = {
  jobDir: JOB_DIR,
  graderZip: '/data/grading-files/grader-xyz.zip',
  studentZip: '/data/submissions/upload-abc.zip',
  studentFile: null,
  hasTextAnswer: false,
};

/**
 * Stands in for a started GradingContainer. Files the "grader wrote" live in `files`,
 * keyed by workspace-relative path; readFile returns null for anything not there.
 */
interface FakeContainer {
  files: Map<string, ContainerFile>;
  prepare: Mock<() => Promise<void>>;
  run: Mock<() => Promise<ContainerResult>>;
  readFile: Mock<
    (relative: string, maxBytes: number) => Promise<ContainerFile | null>
  >;
  remove: Mock<() => Promise<void>>;
  snapshotWorkspace: Mock<() => Promise<WorkspaceSnapshot | null>>;
  saveActivityLog: Mock<(destination: string) => Promise<SavedActivityLog>>;
}

// strace -f lines the real parser understands: a program run, a process start, a delete
const SAMPLE_LOG = [
  '101  12:00:00.000001 execve("/usr/local/bin/node", ["node", "teachers/grade.js"], 0x7ffd /* 3 vars */) = 0 <0.000200>',
  '101  12:00:00.000002 clone(child_stack=NULL, flags=CLONE_CHILD_SETTID|SIGCHLD) = 102 <0.000050>',
  '102  12:00:00.000003 unlinkat(AT_FDCWD, "teachers/secret.txt", 0) = 0 <0.000010>',
  '+++ exited with 0 +++',
].join('\n');
const SAMPLE_GZ = gzipSync(Buffer.from(SAMPLE_LOG));

/** Writes the gzipped sample log where the worker asked, as the real container would. */
async function saveSampleLog(
  destination: string,
  status: ActivityStatusEnum = ActivityStatusEnum.RECORDED,
): Promise<SavedActivityLog> {
  await fsp.writeFile(destination, SAMPLE_GZ);
  return { status, bytes: SAMPLE_GZ.length };
}

function makeFakeContainer(): FakeContainer {
  const files = new Map<string, ContainerFile>();
  return {
    files,
    prepare: vi.fn(async () => {}),
    run: vi.fn(() => Promise.resolve(result())),
    readFile: vi.fn((relative: string) =>
      Promise.resolve(files.get(relative) ?? null),
    ),
    remove: vi.fn(async () => {}),
    snapshotWorkspace: vi.fn(() =>
      Promise.resolve<WorkspaceSnapshot | null>({
        truncated: false,
        entries: [],
      }),
    ),
    saveActivityLog: vi.fn((destination: string) => saveSampleLog(destination)),
  };
}

function file(content: string | Buffer, truncated = false): ContainerFile {
  return { content: Buffer.from(content), truncated };
}

function makeConfig(
  overrides: Partial<ResolvedGraderConfig> = {},
): ResolvedGraderConfig {
  return {
    configId: 5,
    name: 'Step config',
    isSystemDefault: false,
    image: 'node:20-bullseye',
    networkAccess: NetworkAccessEnum.NONE,
    timeoutSeconds: 30,
    memoryMb: 512,
    requestedTimeoutSeconds: 30,
    requestedMemoryMb: 512,
    inputFilePath: 'teachers/assignment.json',
    outputFilePath: 'out/out.json',
    reportFilePath: null,
    studentDir: 'student',
    graderDir: 'teachers',
    textAnswerFileName: 'answer.txt',
    command: 'bash teachers/run.sh',
    workingDir: '.',
    unwrapSingleFolder: true,
    recordActivity: false,
    recordFileOpens: false,
    ...overrides,
  };
}

/** The result of a grader check the step's grader passed. */
function passed(overrides: Partial<GraderCheck> = {}): GraderCheck {
  return {
    fingerprint: graderFingerprint('sha-now', null, DEFAULT_CONFIG),
    graderSha256: 'sha-now',
    graderFileName: 'lab.zip',
    passed: true,
    problems: [],
    notCovered: [],
    notCoveredCount: 0,
    runId: 1,
    sampleName: 'Full credit',
    checkedAt: '2026-12-30T00:00:00.000Z',
    confirmation: null,
    ...overrides,
  };
}

function makeSubmission(overrides: Partial<Submission> = {}): Submission {
  const step = Object.assign(new Step(), {
    id: STEP_ID,
    points: 10,
    assignment: Object.assign(new Assignment(), { id: 31 }),
    graderCheck: passed(),
  });
  const user = Object.assign(new User(), { id: 41 });
  const solution = Object.assign(new Solution(), { id: 21, step, user });
  return Object.assign(new Submission(), {
    id: SUBMISSION_ID,
    content: 'upload-abc.zip',
    status: GradingStatusEnum.QUEUED,
    feedback_html: '',
    solution,
    ...overrides,
  });
}

function makeRun(overrides: Partial<GradingRun> = {}): GradingRun {
  return Object.assign(new GradingRun(), {
    id: 100,
    runNumber: 1,
    trigger: GradingRunTriggerEnum.SUBMISSION,
    status: GradingStatusEnum.QUEUED,
    ...overrides,
  });
}

function result(overrides: Partial<ContainerResult> = {}): ContainerResult {
  return {
    exitCode: 0,
    timedOut: false,
    stdout: 'grader stdout',
    stderr: '',
    stdoutTruncated: false,
    stderrTruncated: false,
    hostKilled: false,
    ...overrides,
  };
}

interface FakeJob {
  id?: string;
  data: GradingJobData;
  attemptsMade: number;
  opts: { attempts?: number };
  updateData: ReturnType<typeof vi.fn>;
  moveToDelayed: ReturnType<typeof vi.fn>;
}

function makeJob(data: Partial<GradingJobData> = {}): FakeJob {
  return {
    id: 'job-1',
    data: {
      type: SubmissionTypeEnum.FileUpload,
      content: 'upload-abc.zip',
      instructorCodeName: 'grader-xyz.zip',
      submissionId: SUBMISSION_ID,
      runId: 100,
      ...data,
    },
    attemptsMade: 0,
    opts: { attempts: 1 },
    updateData: vi.fn(async () => {}),
    moveToDelayed: vi.fn(async () => {}),
  };
}

function asJob(job: FakeJob): Job<GradingJobData> {
  return stub<Job<GradingJobData>>(job);
}

type Where = Record<string, unknown>;

function statusFilter(where: Where): GradingStatusEnum[] | undefined {
  const status = where.status;
  if (typeof status === 'object' && status !== null && '$in' in status) {
    const list = status.$in;
    if (Array.isArray(list)) {
      return list.filter((s): s is GradingStatusEnum => typeof s === 'string');
    }
  }
  return undefined;
}

/** An in-memory EntityManager that understands the queries the worker makes. */
class FakeEntityManager {
  submissions: Submission[] = [];
  runs: GradingRun[] = [];

  fork = vi.fn(() => this);
  refresh = vi.fn((entity: object) => Promise.resolve(entity));
  flush = vi.fn(() => Promise.resolve());
  populate = vi.fn(() => Promise.resolve());
  transactional = <T>(work: (em: this) => Promise<T>) => work(this);

  find = vi.fn((entity: unknown, where: Where) => {
    if (entity !== Submission) return Promise.resolve([]);
    const statuses = statusFilter(where) ?? [];
    return Promise.resolve(
      this.submissions.filter((s) => statuses.includes(s.status)),
    );
  });

  findOne = vi.fn((entity: unknown, where: Where) =>
    Promise.resolve(this.match(entity, where)),
  );

  private match(entity: unknown, where: Where) {
    const statuses = statusFilter(where);
    if (entity === Submission) {
      return (
        this.submissions.find(
          (s) =>
            s.id === where.id && (!statuses || statuses.includes(s.status)),
        ) ?? null
      );
    }
    if (entity === GradingRun) {
      const forSubmission = this.runs.filter(
        (r) => r.submission.id === where.submission,
      );
      if (where.id !== undefined) {
        return forSubmission.find((r) => r.id === where.id) ?? null;
      }
      const matching = forSubmission
        .filter((r) => !statuses || statuses.includes(r.status))
        .sort((a, b) => b.runNumber - a.runNumber);
      return matching[0] ?? null;
    }
    return null;
  }

  // Only what closeSkippedRun needs: runs by id, optionally with one exact status
  nativeUpdate = vi.fn(
    (entity: unknown, where: Where, data: Partial<GradingRun>) => {
      if (entity !== GradingRun) return Promise.resolve(0);
      const matching = this.runs.filter(
        (r) =>
          r.id === where.id &&
          (where.status === undefined || r.status === where.status),
      );
      matching.forEach((r) => Object.assign(r, data));
      return Promise.resolve(matching.length);
    },
  );

  addSubmission(submission: Submission) {
    this.submissions.push(submission);
    return submission;
  }

  addRun(submission: Submission, overrides: Partial<GradingRun> = {}) {
    const run = makeRun({ submission, ...overrides });
    this.runs.push(run);
    return run;
  }
}

async function flushPromises() {
  for (let i = 0; i < 5; i++) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

describe('GradingWorker', () => {
  let em: FakeEntityManager;
  let stepCompletion: { evaluateStepCompletion: ReturnType<typeof vi.fn> };
  const notifyAssignmentGraded = vi.fn(() => Promise.resolve(false));
  const queueScan = vi.fn();
  const notifyGradingFailed = vi.fn();
  const notifyGradingHeld = vi.fn();
  let queue: { getJobs: ReturnType<typeof vi.fn> };
  let worker: GradingWorker;
  let container: FakeContainer;
  let config: ResolvedGraderConfig;
  let loggerError: MockInstance<Logger['error']>;
  let loggerWarn: MockInstance<Logger['warn']>;
  let loggerLog: MockInstance<Logger['log']>;
  // STORAGE_DIR for every test, so saved activity logs land somewhere disposable
  let storageDir: string;

  beforeAll(async () => {
    storageDir = await fsp.mkdtemp(
      path.join(os.tmpdir(), 'grading-worker-spec-'),
    );
  });

  afterAll(async () => {
    await fsp.rm(storageDir, { recursive: true, force: true });
  });

  function createWorker() {
    return new GradingWorker(
      stub<EntityManager>(em),
      stub<StepCompletionService>(stepCompletion),
      stub<GradingQueueService>({ queue }),
      stub<GraderImageBuilder>({
        imageForRun: h.imageForRun,
        isImagePending: h.isImagePending,
        layerImages: h.layerImages,
      }),
      stub<NotificationsService>({ notifyAssignmentGraded }),
      stub<SimilarityQueueService>({ queueScan }),
      stub<EventNotificationsService>({
        notifyGradingFailed,
        notifyGradingHeld,
      }),
    );
  }

  function currentWorker() {
    const instance = h.FakeWorker.instances.at(-1);
    if (!instance) throw new Error('Worker was not constructed');
    return instance;
  }

  function processor(): Processor {
    const fn = currentWorker().processor;
    if (typeof fn !== 'function') throw new Error('No processor');
    return (job, token) => Promise.resolve(fn(job, token));
  }

  function handler(event: string): Listener {
    const fn = currentWorker().handlers.get(event);
    if (!fn) throw new Error(`No ${event} handler`);
    return fn;
  }

  /** Set what the grader "wrote" in the container and how its run ended. */
  function graderWrites(
    files: Record<string, string | Buffer | ContainerFile>,
    containerResult: ContainerResult = result(),
  ) {
    container.files.clear();
    for (const [rel, data] of Object.entries(files)) {
      container.files.set(
        rel,
        typeof data === 'string' || Buffer.isBuffer(data) ? file(data) : data,
      );
    }
    container.run.mockResolvedValue(containerResult);
  }

  function output(score: unknown, feedbackHtml: unknown = '<p>ok</p>') {
    return { 'out/out.json': JSON.stringify({ score, feedbackHtml }) };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    h.FakeWorker.instances = [];
    em = new FakeEntityManager();
    stepCompletion = {
      evaluateStepCompletion: vi.fn(() => Promise.resolve(true)),
    };
    queue = { getJobs: vi.fn(() => Promise.resolve([])) };
    worker = createWorker();

    container = makeFakeContainer();
    config = makeConfig();
    vi.mocked(getJobDir).mockReturnValue(JOB_DIR);
    vi.mocked(resolveConfigForStep).mockResolvedValue(config);
    vi.mocked(prepareWorkspace).mockResolvedValue(JOB_FILES);
    h.startContainer.mockResolvedValue(stub<GradingContainer>(container));
    h.startPair.mockImplementation(async ({ files, config, graderImage }) => {
      await h.startContainer(files, config, graderImage);
      return new h.FakePair(container, container.prepare, container.remove);
    });
    vi.mocked(cleanupWorkspace).mockResolvedValue(undefined);
    vi.mocked(createQueuedRun).mockImplementation(
      (_em, submission, trigger) => {
        const run = makeRun({
          id: 200 + em.runs.length,
          runNumber: em.runs.length + 1,
          submission,
          trigger,
        });
        em.runs.push(run);
        return Promise.resolve(run);
      },
    );
    graderWrites(output(8));
    vi.mocked(removeOrphanedActivityLogs).mockResolvedValue(0);
    vi.stubEnv('STORAGE_DIR', storageDir);

    loggerError = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    loggerWarn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    loggerLog = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    loggerError.mockRestore();
    loggerWarn.mockRestore();
    loggerLog.mockRestore();
  });

  describe('lifecycle', () => {
    it('creates a grading worker with one job at a time', () => {
      vi.stubEnv('QUEUE_PREFIX', 'spec-prefix');
      worker.onModuleInit();

      const instance = currentWorker();
      expect(instance.name).toBe('grading');
      expect(instance.opts).toMatchObject({
        prefix: 'spec-prefix',
        concurrency: 1,
        connection: { maxRetriesPerRequest: null },
      });
      expect([...instance.handlers.keys()].sort()).toEqual([
        'completed',
        'error',
        'failed',
      ]);
    });

    it('logs and rethrows when the worker cannot be created', () => {
      const err = new Error('bad redis options');
      h.FakeWorker.failNextConstruction = err;
      expect(() => worker.onModuleInit()).toThrow(err);
      expect(loggerError).toHaveBeenCalledWith(
        'Failed to initialize GradingWorker',
        err.stack,
      );
    });

    it('closes the worker on shutdown', async () => {
      worker.onModuleInit();
      await worker.onModuleDestroy();
      expect(currentWorker().close).toHaveBeenCalledTimes(1);
    });

    it('does nothing on shutdown when the worker never started', async () => {
      await expect(worker.onModuleDestroy()).resolves.toBeUndefined();
    });

    it('logs worker errors and completed jobs', () => {
      worker.onModuleInit();
      const err = new Error('connection lost');
      handler('error')(err);
      handler('completed')({ id: 'job-9' });
      expect(loggerError).toHaveBeenCalledWith('Worker error', err.stack);
      expect(loggerLog).toHaveBeenCalledWith('Job job-9 completed');
    });
  });

  describe('processing a job', () => {
    let submission: Submission;
    let run: GradingRun;

    beforeEach(() => {
      submission = em.addSubmission(makeSubmission());
      run = em.addRun(submission);
      worker.onModuleInit();
    });

    describe('stale jobs', () => {
      it('rejects a job whose submission no longer exists', async () => {
        const promise = processor()(asJob(makeJob({ submissionId: 999 })));
        await expect(promise).rejects.toBeInstanceOf(StaleGradingJobError);
        await expect(promise).rejects.toThrow(
          'Submission with id 999 not found',
        );
        expect(cleanupWorkspace).not.toHaveBeenCalled();
      });

      it.each([
        GradingStatusEnum.GRADED,
        GradingStatusEnum.ERROR,
        GradingStatusEnum.AWAITING_REVIEW,
      ])('skips a submission that is %s', async (status) => {
        submission.status = status;
        await expect(processor()(asJob(makeJob()))).rejects.toThrow(
          `Job does not match submission ${SUBMISSION_ID} (status ${status}); skipping it`,
        );
        expect(submission.status).toBe(status);
        expect(run.status).toBe(GradingStatusEnum.QUEUED);
        expect(em.flush).not.toHaveBeenCalled();
        expect(h.startContainer).not.toHaveBeenCalled();
      });

      it('leaves a grade given by hand just before the run starts', async () => {
        em.refresh.mockImplementationOnce((entity) => {
          Object.assign(submission, {
            status: GradingStatusEnum.GRADED,
            grade: 9,
          });
          return Promise.resolve(entity);
        });
        await expect(processor()(asJob(makeJob()))).rejects.toBeInstanceOf(
          StaleGradingJobError,
        );
        expect(submission).toMatchObject({
          status: GradingStatusEnum.GRADED,
          grade: 9,
        });
        expect(run.status).toBe(GradingStatusEnum.QUEUED);
        expect(h.startContainer).not.toHaveBeenCalled();
      });

      it('skips a job whose content does not match the submission', async () => {
        await expect(
          processor()(asJob(makeJob({ content: 'other-file.zip' }))),
        ).rejects.toBeInstanceOf(StaleGradingJobError);
        expect(submission.status).toBe(GradingStatusEnum.QUEUED);
      });

      it('treats missing submission content as an empty string', async () => {
        submission.content = undefined;
        await processor()(asJob(makeJob({ content: '' })));
        expect(submission.status).toBe(GradingStatusEnum.GRADED);
      });
    });

    describe('starting the run', () => {
      it('marks the queued run and the submission RUNNING before grading', async () => {
        const seen: Partial<Record<'submission' | 'run', GradingStatusEnum>> =
          {};
        vi.mocked(resolveConfigForStep).mockImplementation(() => {
          seen.submission = submission.status;
          seen.run = run.status;
          return Promise.resolve(config);
        });

        await processor()(asJob(makeJob()));

        expect(seen).toEqual({
          submission: GradingStatusEnum.RUNNING,
          run: GradingStatusEnum.RUNNING,
        });
        expect(run.workerId).toBe(WORKER_ID);
        expect(run.graderFileName).toBe('grader-xyz.zip');
        expect(run.startedAt).toBeInstanceOf(Date);
        expect(submission.gradingStartedAt).toBe(run.startedAt);
        expect(createQueuedRun).not.toHaveBeenCalled();
      });

      it("uses the step's current grader when it was replaced while the job waited", async () => {
        submission.solution.step.gradingFileName = 'replaced.zip';
        await processor()(asJob(makeJob()));
        expect(prepareWorkspace).toHaveBeenCalledWith(
          expect.objectContaining({ graderFileName: 'replaced.zip' }),
        );
        expect(run.graderFileName).toBe('replaced.zip');
      });

      it('accepts a RUNNING submission (a stalled job picked up again)', async () => {
        submission.status = GradingStatusEnum.RUNNING;
        await processor()(asJob(makeJob()));
        expect(submission.status).toBe(GradingStatusEnum.GRADED);
      });

      it('uses the latest unfinished run for a job queued before runs existed', async () => {
        const older = em.addRun(submission, {
          id: 98,
          runNumber: 0,
          status: GradingStatusEnum.GRADED,
        });
        const job = makeJob({ runId: undefined });

        await processor()(asJob(job));

        expect(run.status).toBe(GradingStatusEnum.GRADED);
        expect(older.status).toBe(GradingStatusEnum.GRADED);
        expect(createQueuedRun).not.toHaveBeenCalled();
        expect(job.updateData).not.toHaveBeenCalled();
      });

      it('creates a SUBMISSION run when the job has no run at all', async () => {
        em.runs = [];
        const job = makeJob({ runId: undefined });

        await processor()(asJob(job));

        expect(createQueuedRun).toHaveBeenCalledWith(
          em,
          submission,
          GradingRunTriggerEnum.SUBMISSION,
          { graderFileName: 'grader-xyz.zip' },
        );
        const created = em.runs[0];
        expect(created.jobId).toBe('job-1');
        expect(created.status).toBe(GradingStatusEnum.GRADED);
        expect(job.updateData).toHaveBeenCalledWith({
          ...job.data,
          runId: created.id,
        });
      });

      it('stores a null jobId when the job has no id', async () => {
        em.runs = [];
        const job = makeJob({ runId: undefined });
        job.id = undefined;
        await processor()(asJob(job));
        expect(em.runs[0].jobId).toBeNull();
      });

      it('closes a run left RUNNING by a crashed worker and records a retry run', async () => {
        run.status = GradingStatusEnum.RUNNING;
        run.workerId = 'old-host:123';
        const job = makeJob();

        await processor()(asJob(job));

        expect(run.status).toBe(GradingStatusEnum.ERROR);
        expect(run.finishedAt).toBeInstanceOf(Date);
        expect(run.errorReason).toBe(
          'The grading worker stopped before this run finished',
        );
        expect(run.errorDetail).toBe(
          'Worker old-host:123 stopped (crashed or was shut down) mid-run. The job was retried as a new run.',
        );
        expect(createQueuedRun).toHaveBeenCalledWith(
          em,
          submission,
          GradingRunTriggerEnum.RETRY_AFTER_CRASH,
          { graderFileName: 'grader-xyz.zip' },
        );
        const retry = em.runs[1];
        expect(retry.status).toBe(GradingStatusEnum.GRADED);
        expect(job.updateData).toHaveBeenCalledWith({
          ...job.data,
          runId: retry.id,
        });
      });

      it('names an unknown worker when the crashed run has no workerId', async () => {
        run.status = GradingStatusEnum.RUNNING;
        await processor()(asJob(makeJob()));
        expect(run.errorDetail).toContain('Worker unknown stopped');
      });

      it.each([GradingStatusEnum.ERROR, GradingStatusEnum.GRADED])(
        'skips a job whose run already finished as %s, leaving it and the submission alone',
        async (status) => {
          // e.g. an old job turning up after a regrade queued a newer run
          run.status = status;
          run.errorReason = 'earlier failure';

          await expect(processor()(asJob(makeJob()))).rejects.toBeInstanceOf(
            StaleGradingJobError,
          );

          expect(run.status).toBe(status);
          expect(run.errorReason).toBe('earlier failure');
          expect(submission.status).toBe(GradingStatusEnum.QUEUED);
          expect(createQueuedRun).not.toHaveBeenCalled();
          expect(h.startContainer).not.toHaveBeenCalled();
        },
      );
    });

    describe('successful grading', () => {
      it('records the grade on the submission and run, then cleans up', async () => {
        graderWrites(output(8, '<p>Nice</p>'), result({ stdout: 'all good' }));

        await expect(processor()(asJob(makeJob()))).resolves.toBeUndefined();

        expect(resolveConfigForStep).toHaveBeenCalledWith(em, STEP_ID);
        expect(prepareWorkspace).toHaveBeenCalledWith({
          submissionId: SUBMISSION_ID,
          runId: run.id,
          type: SubmissionTypeEnum.FileUpload,
          content: 'upload-abc.zip',
          graderFileName: 'grader-xyz.zip',
          totalPoints: 10,
          config,
          isolated: true,
        });
        expect(h.startContainer).toHaveBeenCalledWith(JOB_FILES, config, {
          tag: 'platform:test',
          graderBaked: false,
          build: null,
        });
        expect(container.prepare).toHaveBeenCalledTimes(1);
        expect(container.run).toHaveBeenCalledTimes(1);
        // No report path configured, so only the output is read
        expect(container.readFile).toHaveBeenCalledTimes(1);
        expect(container.readFile).toHaveBeenCalledWith(
          'out/out.json',
          MAX_OUTPUT_BYTES,
        );

        expect(submission).toMatchObject({
          grade: 8,
          feedback_html: '<p>Nice</p>',
          status: GradingStatusEnum.GRADED,
          gradingError: null,
        });
        expect(submission.gradingFinishedAt).toBeInstanceOf(Date);

        expect(run).toMatchObject({
          status: GradingStatusEnum.GRADED,
          configSnapshot: config,
          image: 'node:20-bullseye',
          phase: null,
          exitCode: 0,
          timedOut: false,
          stdout: 'all good',
          stderr: '',
          rawOutput: JSON.stringify({ score: 8, feedbackHtml: '<p>Nice</p>' }),
          reportedScore: 8,
          finalScore: 8,
          feedbackHtml: '<p>Nice</p>',
          report: null,
          reportTruncated: false,
          errorReason: null,
          errorDetail: null,
        });
        expect(run.finishedAt).toBeInstanceOf(Date);

        expect(stepCompletion.evaluateStepCompletion).toHaveBeenCalledWith(
          submission.solution,
          em,
        );
        expect(container.remove).toHaveBeenCalledTimes(1);
        expect(cleanupWorkspace).toHaveBeenCalledWith(JOB_DIR);
        // The container goes first, then the host folder it had mounted
        expect(container.remove.mock.invocationCallOrder[0]).toBeLessThan(
          vi.mocked(cleanupWorkspace).mock.invocationCallOrder[0],
        );
      });

      describe('the grader check', () => {
        it('keeps the submission in a container without the tests', async () => {
          graderWrites(output(8));

          await processor()(asJob(makeJob()), 'token');

          expect(h.startAlone).not.toHaveBeenCalled();
          expect(prepareWorkspace).toHaveBeenCalledWith(
            expect.objectContaining({ isolated: true }),
          );
          expect(h.startPair).toHaveBeenCalledWith(
            expect.objectContaining({
              // Never the grader image, which has the tests built in
              studentImage: { tag: 'setup:test', graderBaked: false },
            }),
          );
          expect(container.prepare).toHaveBeenCalledTimes(1);
          expect(container.remove).toHaveBeenCalledTimes(1);
          expect(run.isolated).toBe(true);
          expect(submission.grade).toBe(8);
        });

        it.each([
          ['the grader never passed it', null],
          [
            'the grader failed it',
            passed({ passed: false, problems: ['Lost points'] }),
          ],
          ['the grader changed', passed({ fingerprint: 'another' })],
          [
            'the uncovered files were never confirmed',
            passed({ notCovered: ['main.go'], notCoveredCount: 1 }),
          ],
        ])('waits when %s', async (_name, check) => {
          submission.solution.step.graderCheck = check;
          const job = makeJob();

          await expect(processor()(asJob(job), 'token')).rejects.toBeInstanceOf(
            DelayedError,
          );

          expect(job.moveToDelayed).toHaveBeenCalledWith(
            expect.any(Number),
            'token',
          );
          expect(notifyGradingHeld).toHaveBeenCalledWith(SUBMISSION_ID);
          expect(submission.grade).toBeUndefined();
          expect(h.startAlone).not.toHaveBeenCalled();
          expect(h.startPair).not.toHaveBeenCalled();
          expect(submission.status).toBe(GradingStatusEnum.QUEUED);
          expect(run.status).toBe(GradingStatusEnum.QUEUED);
        });

        it('uses no attempt while it waits, and counts it once it is graded', async () => {
          const { solution } = submission;
          solution.attempts = 2;
          solution.step.graderCheck = null;
          await expect(
            processor()(asJob(makeJob()), 'token'),
          ).rejects.toBeInstanceOf(DelayedError);
          expect(submission.isOnHold).toBe(true);
          expect(solution.attempts).toBe(1);

          solution.step.graderCheck = passed();
          await processor()(asJob(makeJob({ checkWaitSince: 5 })), 'token');
          expect(submission.isOnHold).toBe(false);
          expect(solution.attempts).toBe(2);
          expect(submission.grade).toBe(8);
        });

        it('grades in one container, without a check, when the teacher chose that', async () => {
          const { solution } = submission;
          solution.attempts = 0;
          submission.isOnHold = true;
          solution.step.graderCheck = null;
          solution.step.singleContainer = { userId: 1, at: 'then' };
          graderWrites(output(8));
          h.startAlone.mockImplementationOnce(h.startContainer);

          await processor()(asJob(makeJob({ checkWaitSince: 5 })), 'token');

          expect(h.startAlone).toHaveBeenCalledTimes(1);
          expect(h.startPair).not.toHaveBeenCalled();
          expect(prepareWorkspace).toHaveBeenCalledWith(
            expect.objectContaining({ isolated: false }),
          );
          expect(run.isolated).toBe(false);
          expect(submission).toMatchObject({ grade: 8, isOnHold: false });
          expect(solution.attempts).toBe(1);
          expect(notifyGradingHeld).not.toHaveBeenCalled();
        });

        it('does not give back the attempt of a re-run', async () => {
          submission.solution.attempts = 2;
          submission.solution.step.graderCheck = null;
          run.trigger = GradingRunTriggerEnum.REGRADE;
          await expect(
            processor()(asJob(makeJob()), 'token'),
          ).rejects.toBeInstanceOf(DelayedError);
          expect(submission.isOnHold).toBe(false);
          expect(submission.solution.attempts).toBe(2);
        });

        it('stays queued when its worker stopped mid-run and the grader changed since', async () => {
          submission.status = GradingStatusEnum.RUNNING;
          run.status = GradingStatusEnum.RUNNING;
          submission.solution.step.graderCheck = null;
          await expect(
            processor()(asJob(makeJob()), 'token'),
          ).rejects.toBeInstanceOf(DelayedError);
          expect(submission.status).toBe(GradingStatusEnum.QUEUED);
        });

        it('warns only the first time a submission waits', async () => {
          submission.solution.step.graderCheck = passed({ fingerprint: 'x' });
          const job = makeJob({ checkWaitSince: 5 });
          await expect(processor()(asJob(job), 'token')).rejects.toBeInstanceOf(
            DelayedError,
          );
          expect(job.updateData).not.toHaveBeenCalled();
          expect(notifyGradingHeld).not.toHaveBeenCalled();
          expect(loggerWarn).not.toHaveBeenCalled();
        });
      });

      it('runs the steps in order: start, prepare, run, read report, read output', async () => {
        config = makeConfig({ reportFilePath: 'out/report.md' });
        vi.mocked(resolveConfigForStep).mockResolvedValue(config);
        graderWrites({ ...output(5), 'out/report.md': '# Report' });

        await processor()(asJob(makeJob()));

        const order = [
          vi.mocked(prepareWorkspace).mock.invocationCallOrder[0],
          h.startContainer.mock.invocationCallOrder[0],
          container.prepare.mock.invocationCallOrder[0],
          container.run.mock.invocationCallOrder[0],
          container.readFile.mock.invocationCallOrder[0],
          container.readFile.mock.invocationCallOrder[1],
          container.remove.mock.invocationCallOrder[0],
          vi.mocked(cleanupWorkspace).mock.invocationCallOrder[0],
        ];
        expect(order).toEqual([...order].sort((a, b) => a - b));
        expect(container.readFile.mock.calls).toEqual([
          ['out/report.md', MAX_REPORT_BYTES],
          ['out/out.json', MAX_OUTPUT_BYTES],
        ]);
      });

      it('passes the job files for a text answer through to the container', async () => {
        const textFiles: JobFiles = {
          ...JOB_FILES,
          studentZip: null,
          hasTextAnswer: true,
        };
        vi.mocked(prepareWorkspace).mockResolvedValue(textFiles);
        submission.content = 'my answer';

        await processor()(
          asJob(
            makeJob({
              type: SubmissionTypeEnum.PlainText,
              content: 'my answer',
            }),
          ),
        );

        expect(h.startContainer).toHaveBeenCalledWith(textFiles, config, {
          tag: 'platform:test',
          graderBaked: false,
          build: null,
        });
        expect(submission.status).toBe(GradingStatusEnum.GRADED);
      });

      it('caps the score at the step points but keeps the reported score', async () => {
        graderWrites(output(15));
        await processor()(asJob(makeJob()));
        expect(submission.grade).toBe(10);
        expect(run.finalScore).toBe(10);
        expect(run.reportedScore).toBe(15);
      });

      it('accepts a score of zero', async () => {
        graderWrites(output(0));
        await processor()(asJob(makeJob()));
        expect(submission.status).toBe(GradingStatusEnum.GRADED);
        expect(submission.grade).toBe(0);
      });

      it('reads the optional report file', async () => {
        config = makeConfig({ reportFilePath: 'out/report.md' });
        vi.mocked(resolveConfigForStep).mockResolvedValue(config);
        graderWrites({ ...output(5), 'out/report.md': '# Report' });

        await processor()(asJob(makeJob()));

        expect(run.report).toBe('# Report');
        expect(run.reportTruncated).toBe(false);
      });

      it('stores a truncated report and flags it', async () => {
        config = makeConfig({ reportFilePath: 'report.txt' });
        vi.mocked(resolveConfigForStep).mockResolvedValue(config);
        // The container caps the read; the worker keeps what came back
        graderWrites({
          ...output(5),
          'report.txt': file(Buffer.alloc(MAX_REPORT_BYTES, 'r'), true),
        });

        await processor()(asJob(makeJob()));

        expect(container.readFile).toHaveBeenCalledWith(
          'report.txt',
          MAX_REPORT_BYTES,
        );
        expect(run.report).toHaveLength(MAX_REPORT_BYTES);
        expect(run.reportTruncated).toBe(true);
        expect(submission.status).toBe(GradingStatusEnum.GRADED);
      });

      it('leaves the report empty when the grader did not write one', async () => {
        config = makeConfig({ reportFilePath: 'out/report.md' });
        vi.mocked(resolveConfigForStep).mockResolvedValue(config);

        await processor()(asJob(makeJob()));

        expect(container.readFile).toHaveBeenCalledWith(
          'out/report.md',
          MAX_REPORT_BYTES,
        );
        expect(run.report).toBeNull();
        expect(run.reportTruncated).toBe(false);
        expect(submission.status).toBe(GradingStatusEnum.GRADED);
      });

      it('accepts output that exactly fills the 2 MB limit', async () => {
        const json = JSON.stringify({ score: 3, feedbackHtml: '' });
        const padded = json + ' '.repeat(MAX_OUTPUT_BYTES - json.length);
        graderWrites({ 'out/out.json': padded });

        await processor()(asJob(makeJob()));

        expect(submission.status).toBe(GradingStatusEnum.GRADED);
        expect(submission.grade).toBe(3);
      });

      it('caps the raw output stored on the run', async () => {
        const feedback = 'x'.repeat(70 * 1024);
        graderWrites(output(1, feedback));
        await processor()(asJob(makeJob()));
        expect(run.rawOutput).toHaveLength(64 * 1024);
        expect(submission.feedback_html).toBe(feedback);
      });

      it('still succeeds when evaluating step completion fails', async () => {
        const err = new Error('populate failed');
        stepCompletion.evaluateStepCompletion.mockRejectedValue(err);

        await expect(processor()(asJob(makeJob()))).resolves.toBeUndefined();

        expect(submission.status).toBe(GradingStatusEnum.GRADED);
        expect(loggerError).toHaveBeenCalledWith(
          'Error evaluating step completion after auto-grade',
          err.stack,
        );
      });
    });

    describe('grading failures', () => {
      async function expectFailure(
        expected: {
          reason: string;
          phase: GradingRunPhaseEnum | null;
          // false when the failure came before a container existed
          containerStarted?: boolean;
        },
        thrown?: unknown,
      ) {
        const promise = processor()(asJob(makeJob()));
        if (thrown !== undefined) {
          await expect(promise).rejects.toBe(thrown);
        } else {
          await expect(promise).rejects.toBeInstanceOf(GradingError);
          await expect(promise).rejects.toThrow(expected.reason);
        }
        expect(submission).toMatchObject({
          grade: null,
          feedback_html: '',
          status: GradingStatusEnum.ERROR,
          gradingError: expected.reason,
        });
        expect(submission.gradingFinishedAt).toBeInstanceOf(Date);
        expect(run.status).toBe(GradingStatusEnum.ERROR);
        expect(run.errorReason).toBe(expected.reason);
        expect(run.phase).toBe(expected.phase);
        expect(run.finishedAt).toBeInstanceOf(Date);
        // A failed attempt still counts towards step completion
        expect(stepCompletion.evaluateStepCompletion).toHaveBeenCalledWith(
          submission.solution,
          em,
        );
        expect(container.remove).toHaveBeenCalledTimes(
          expected.containerStarted === false ? 0 : 1,
        );
        expect(cleanupWorkspace).toHaveBeenCalledWith(JOB_DIR);
      }

      it('waits for a grader image that is still building instead of building it in the grading slot', async () => {
        h.isImagePending.mockResolvedValueOnce(true);
        const job = makeJob();

        await expect(
          processor()(asJob(job), 'lock-token'),
        ).rejects.toBeInstanceOf(DelayedError);
        expect(job.moveToDelayed).toHaveBeenCalledWith(
          expect.any(Number),
          'lock-token',
        );
        expect(job.updateData).toHaveBeenCalledTimes(1);
        const [saved] = job.updateData.mock.calls[0] as [GradingJobData];
        expect(saved).toEqual({
          ...job.data,
          imageWaitSince: saved.imageWaitSince,
        });
        expect(typeof saved.imageWaitSince).toBe('number');
        // Nothing was started: the run and submission stay queued
        expect(h.startContainer).not.toHaveBeenCalled();
        expect(h.imageForRun).not.toHaveBeenCalled();
        expect(submission.status).toBe(GradingStatusEnum.QUEUED);
      });

      it('builds the image in the run after waiting longer than the build limit', async () => {
        h.isImagePending.mockResolvedValueOnce(true);
        graderWrites({}, result({ exitCode: 1 }));
        // Waiting since longer ago than 900 s plus the 600 s margin
        const job = makeJob({ imageWaitSince: Date.now() - 1_600_000 });

        await expect(processor()(asJob(job), 'lock-token')).rejects.toThrow(
          'Grader exited with code 1',
        );
        expect(job.moveToDelayed).not.toHaveBeenCalled();
        expect(h.imageForRun).toHaveBeenCalled();
        expect(h.startContainer).toHaveBeenCalled();
      });

      it('fails in the SETUP phase, before any container, when the grader image failed to build', async () => {
        const reason =
          "The grader's setup command failed when its image was built. Your teacher can see why on the grader config.";
        h.imageForRun.mockRejectedValueOnce(
          new GradingError(reason, { cause: new Error('apt-get: exit 100') }),
        );
        await expectFailure({
          reason,
          phase: GradingRunPhaseEnum.SETUP,
          containerStarted: false,
        });
        expect(h.startContainer).not.toHaveBeenCalled();
        expect(run.errorDetail).toContain('apt-get: exit 100');
      });

      it('runs on the built image and records it on the run', async () => {
        const build = { id: 7 };
        const runImage = {
          tag: 'stepladder-build:0123456789abcdef',
          graderBaked: true,
          build,
        };
        h.imageForRun.mockResolvedValueOnce(runImage);
        graderWrites({}, result({ exitCode: 1 }));
        await expect(processor()(asJob(makeJob()))).rejects.toThrow(
          'Grader exited with code 1',
        );
        expect(h.startContainer).toHaveBeenCalledWith(
          JOB_FILES,
          config,
          runImage,
        );
        expect(run.imageTag).toBe(runImage.tag);
        expect(run.imageBuild).toBe(build);
      });

      it('reports a timeout during the RUN phase and keeps the output', async () => {
        graderWrites(
          {},
          result({
            exitCode: null,
            timedOut: true,
            stdout: 'partial',
            stdoutTruncated: true,
          }),
        );
        await expectFailure({
          reason: 'Grading timed out after 30 seconds',
          phase: GradingRunPhaseEnum.RUN,
        });
        expect(run).toMatchObject({
          timedOut: true,
          exitCode: null,
          stdout: 'partial',
          stdoutTruncated: true,
          errorDetail: 'Grading timed out after 30 seconds',
        });
      });

      it('saves the report after a timeout', async () => {
        config = makeConfig({ reportFilePath: 'report.txt' });
        vi.mocked(resolveConfigForStep).mockResolvedValue(config);
        graderWrites(
          { 'report.txt': 'got as far as test 4' },
          result({ exitCode: null, timedOut: true }),
        );
        await expectFailure({
          reason: 'Grading timed out after 30 seconds',
          phase: GradingRunPhaseEnum.RUN,
        });
        expect(run.report).toBe('got as far as test 4');
      });

      it('still reports a timeout when the report cannot be read from a killed container', async () => {
        // The host killed the container (the grader ignored its own timeout), so reading
        // the report fails; that must not hide why the run failed
        config = makeConfig({ reportFilePath: 'report.txt' });
        vi.mocked(resolveConfigForStep).mockResolvedValue(config);
        container.run.mockResolvedValue(
          result({ exitCode: null, timedOut: true }),
        );
        container.readFile.mockRejectedValue(
          new Error('(HTTP code 409) container is not running'),
        );

        await expectFailure({
          reason: 'Grading timed out after 30 seconds',
          phase: GradingRunPhaseEnum.RUN,
        });
        expect(run.timedOut).toBe(true);
        expect(run.report).toBeNull();
      });

      it('reports a non-zero exit code and still saves the report', async () => {
        config = makeConfig({ reportFilePath: 'report.txt' });
        vi.mocked(resolveConfigForStep).mockResolvedValue(config);
        graderWrites(
          { 'report.txt': file('tests failed: 3', true) },
          result({ exitCode: 2, stderr: 'boom' }),
        );
        await expectFailure({
          reason: 'Grader exited with code 2',
          phase: GradingRunPhaseEnum.RUN,
        });
        expect(run).toMatchObject({
          exitCode: 2,
          stderr: 'boom',
          report: 'tests failed: 3',
          reportTruncated: true,
        });
        // The output is never read after a failed run
        expect(container.readFile).toHaveBeenCalledTimes(1);
        expect(container.readFile).not.toHaveBeenCalledWith(
          'out/out.json',
          expect.anything(),
        );
      });

      it('reports a missing output file during READ_OUTPUT', async () => {
        graderWrites({});
        await expectFailure({
          reason: 'Grader did not write out/out.json',
          phase: GradingRunPhaseEnum.READ_OUTPUT,
        });
        expect(run.errorDetail).toBe('Grader did not write out/out.json');
        expect(run.rawOutput).toBeNull();
        expect(run.reportedScore).toBeNull();
      });

      it('reports output larger than 2 MB during READ_OUTPUT without storing it', async () => {
        graderWrites({
          'out/out.json': file(Buffer.alloc(MAX_OUTPUT_BYTES, '{'), true),
        });
        await expectFailure({
          reason: 'Grader output out/out.json is larger than 2 MB',
          phase: GradingRunPhaseEnum.READ_OUTPUT,
        });
        expect(container.readFile).toHaveBeenCalledWith(
          'out/out.json',
          MAX_OUTPUT_BYTES,
        );
        expect(run.rawOutput).toBeNull();
      });

      it('reports output that is not JSON and keeps the raw text', async () => {
        graderWrites({ 'out/out.json': 'score: 10' });
        await expectFailure({
          reason: 'Grader output out/out.json is not valid JSON',
          phase: GradingRunPhaseEnum.READ_OUTPUT,
        });
        expect(run.rawOutput).toBe('score: 10');
        expect(run.errorDetail).toContain('Caused by: ');
      });

      it.each([
        ['null', 'null'],
        ['a number', '42'],
        ['missing score', JSON.stringify({ feedbackHtml: '' })],
        ['missing feedbackHtml', JSON.stringify({ score: 1 })],
        ['a string score', JSON.stringify({ score: '5', feedbackHtml: '' })],
        ['a negative score', JSON.stringify({ score: -1, feedbackHtml: '' })],
        [
          'a non-string feedbackHtml',
          JSON.stringify({ score: 1, feedbackHtml: 7 }),
        ],
        ['an infinite score', '{"score": 1e999, "feedbackHtml": ""}'],
      ])('rejects output with %s', async (_label, raw) => {
        graderWrites({ 'out/out.json': raw });
        await expectFailure({
          reason:
            'Grader output must be {"score": <non-negative number>, "feedbackHtml": <string>}',
          phase: GradingRunPhaseEnum.READ_OUTPUT,
        });
        expect(run.reportedScore).toBeNull();
      });

      it('wraps a workspace failure in a PREPARE GradingError', async () => {
        vi.mocked(prepareWorkspace).mockRejectedValue(
          new Error('ENOENT: grader zip missing'),
        );
        await expectFailure({
          reason: PREPARE_FAILED,
          phase: GradingRunPhaseEnum.PREPARE,
          containerStarted: false,
        });
        expect(run.errorDetail).toBe(
          `${PREPARE_FAILED}\nCaused by: ENOENT: grader zip missing`,
        );
        expect(h.startContainer).not.toHaveBeenCalled();
      });

      it('wraps even a GradingError from prepareWorkspace in the generic PREPARE message', async () => {
        vi.mocked(prepareWorkspace).mockRejectedValue(
          new GradingError('Config path "../x" is outside the workspace'),
        );
        await expectFailure({
          reason: PREPARE_FAILED,
          phase: GradingRunPhaseEnum.PREPARE,
          containerStarted: false,
        });
        expect(run.errorDetail).toContain(
          'Caused by: Config path "../x" is outside the workspace',
        );
      });

      it('records a start() GradingError in PREPARE; there is no container to remove', async () => {
        const err = new GradingError(
          'The grader image "x" is no longer approved; pick another image in the step\'s grader config',
        );
        h.startContainer.mockRejectedValue(err);
        await expectFailure(
          {
            reason: err.message,
            phase: GradingRunPhaseEnum.PREPARE,
            containerStarted: false,
          },
          err,
        );
        expect(run.errorDetail).toBe(err.message);
        expect(container.prepare).not.toHaveBeenCalled();
        expect(container.run).not.toHaveBeenCalled();
      });

      it('hides an unexpected start() failure (e.g. Docker unreachable)', async () => {
        const err = new Error('connect ENOENT /var/run/docker.sock');
        h.startContainer.mockRejectedValue(err);
        await expectFailure(
          {
            reason: 'An unexpected error occurred while grading',
            phase: GradingRunPhaseEnum.PREPARE,
            containerStarted: false,
          },
          err,
        );
        expect(run.errorDetail).toBe(err.stack);
      });

      it('records a prepare() GradingError in PREPARE and still removes the container', async () => {
        const err = new GradingError(
          'The submission is too large once unzipped (more than 512 MB)',
        );
        container.prepare.mockRejectedValue(err);
        await expectFailure(
          { reason: err.message, phase: GradingRunPhaseEnum.PREPARE },
          err,
        );
        expect(run.errorDetail).toBe(err.message);
        expect(container.run).not.toHaveBeenCalled();
        expect(container.readFile).not.toHaveBeenCalled();
        expect(run.exitCode).toBeNull();
        expect(run.stdout).toBeNull();
      });

      it('hides an unexpected prepare() failure', async () => {
        const err = new Error('exec create failed');
        container.prepare.mockRejectedValue(err);
        await expectFailure(
          {
            reason: 'An unexpected error occurred while grading',
            phase: GradingRunPhaseEnum.PREPARE,
          },
          err,
        );
      });

      it('passes a GradingError from run() straight through', async () => {
        const err = new GradingError('Grader container could not run');
        container.run.mockRejectedValue(err);
        await expectFailure(
          { reason: err.message, phase: GradingRunPhaseEnum.RUN },
          err,
        );
        expect(run.errorDetail).toBe(err.message);
        expect(container.readFile).not.toHaveBeenCalled();
      });

      it('records an output read failure in READ_OUTPUT as unexpected', async () => {
        const err = new Error('exec inspect failed');
        container.readFile.mockRejectedValue(err);
        await expectFailure(
          {
            reason: 'An unexpected error occurred while grading',
            phase: GradingRunPhaseEnum.READ_OUTPUT,
          },
          err,
        );
      });

      it('hides the message of an unexpected error but keeps its stack for staff', async () => {
        const err = new Error('connect ECONNREFUSED 10.0.0.5:5432');
        vi.mocked(resolveConfigForStep).mockRejectedValue(err);
        await expectFailure(
          {
            reason: 'An unexpected error occurred while grading',
            phase: GradingRunPhaseEnum.PREPARE,
            containerStarted: false,
          },
          err,
        );
        expect(run.errorDetail).toBe(err.stack);
        expect(run.configSnapshot ?? null).toBeNull();
        expect(prepareWorkspace).not.toHaveBeenCalled();
      });

      it('uses the message when an unexpected error has no stack', async () => {
        const err = new Error('no stack here');
        err.stack = undefined;
        container.run.mockRejectedValue(err);
        await expectFailure(
          {
            reason: 'An unexpected error occurred while grading',
            phase: GradingRunPhaseEnum.RUN,
          },
          err,
        );
        expect(run.errorDetail).toBe('no stack here');
      });

      it('stringifies a thrown non-Error', async () => {
        container.run.mockRejectedValue('docker went away');
        await expectFailure(
          {
            reason: 'An unexpected error occurred while grading',
            phase: GradingRunPhaseEnum.RUN,
          },
          'docker went away',
        );
        expect(run.errorDetail).toBe('docker went away');
      });

      it.each([
        ['a string cause', 'socket closed', 'socket closed'],
        ['an object cause', { code: 'E1' }, '{"code":"E1"}'],
      ])('describes %s', async (_label, cause, described) => {
        const err = new GradingError('Run failed', { cause });
        container.run.mockRejectedValue(err);
        await expectFailure(
          { reason: 'Run failed', phase: GradingRunPhaseEnum.RUN },
          err,
        );
        expect(run.errorDetail).toBe(`Run failed\nCaused by: ${described}`);
      });

      it('falls back when a cause cannot be serialized', async () => {
        const cause: Record<string, unknown> = {};
        cause.self = cause;
        const err = new GradingError('Run failed', { cause });
        container.run.mockRejectedValue(err);
        await expectFailure(
          { reason: 'Run failed', phase: GradingRunPhaseEnum.RUN },
          err,
        );
        expect(run.errorDetail).toBe('Run failed\nCaused by: unknown cause');
      });

      it('caps the stored error detail', async () => {
        const err = new GradingError('x'.repeat(20 * 1024));
        container.run.mockRejectedValue(err);
        await expect(processor()(asJob(makeJob()))).rejects.toBe(err);
        expect(run.errorDetail).toHaveLength(16 * 1024);
      });

      it('logs a step completion failure after a grading error', async () => {
        graderWrites({}, result({ exitCode: 1 }));
        const err = new Error('populate failed');
        stepCompletion.evaluateStepCompletion.mockRejectedValue(err);

        await expect(processor()(asJob(makeJob()))).rejects.toThrow(
          'Grader exited with code 1',
        );
        expect(submission.status).toBe(GradingStatusEnum.ERROR);
        expect(loggerError).toHaveBeenCalledWith(
          'Error evaluating step completion after grading error',
          err.stack,
        );
      });

      it('still removes the container and cleans up when recording the error fails', async () => {
        graderWrites({}, result({ exitCode: 1 }));
        const dbErr = new Error('db down');
        // First flush starts the run, second saves the config snapshot, third the image
        em.flush
          .mockResolvedValueOnce(undefined)
          .mockResolvedValueOnce(undefined)
          .mockResolvedValueOnce(undefined)
          .mockRejectedValueOnce(dbErr);

        await expect(processor()(asJob(makeJob()))).rejects.toBe(dbErr);
        expect(container.remove).toHaveBeenCalledTimes(1);
        expect(cleanupWorkspace).toHaveBeenCalledWith(JOB_DIR);
      });

      it('rethrows so BullMQ marks the job failed; a retry of the same job is then skipped as stale', async () => {
        graderWrites({}, result({ exitCode: 1 }));
        const job = makeJob();
        job.opts.attempts = 3;

        await expect(processor()(asJob(job))).rejects.toBeInstanceOf(
          GradingError,
        );
        expect(submission.status).toBe(GradingStatusEnum.ERROR);

        // The worker does not look at attemptsMade/opts.attempts: the first failure is
        // final for the submission, so a BullMQ retry finds it in ERROR and drops it.
        job.attemptsMade = 1;
        await expect(processor()(asJob(job))).rejects.toBeInstanceOf(
          StaleGradingJobError,
        );
        expect(h.startContainer).toHaveBeenCalledTimes(1);
        expect(container.run).toHaveBeenCalledTimes(1);
      });
    });

    describe('activity log', () => {
      const BEFORE: WorkspaceSnapshot = {
        truncated: false,
        entries: [
          ['teachers', 'dir', 4096, 1],
          ['teachers/grade.js', 'file', 100, 1],
          ['teachers/secret.txt', 'file', 10, 1],
          ['student', 'dir', 4096, 1],
          ['student/main.js', 'file', 50, 1],
        ],
      };
      const AFTER: WorkspaceSnapshot = {
        truncated: false,
        entries: [
          // A folder's ctime moves with its contents; it isn't listed itself
          ['teachers', 'dir', 4096, 2],
          ['teachers/grade.js', 'file', 120, 2],
          ['student', 'dir', 4096, 1],
          ['student/main.js', 'file', 50, 1],
          ['out', 'dir', 4096, 2],
          ['out/out.json', 'file', 40, 2],
        ],
      };

      function logsDir() {
        return path.join(storageDir, 'activity-logs');
      }

      function savedLogPath(runId = 100) {
        return path.join(logsDir(), `run-${runId}.log.gz`);
      }

      async function exists(file: string) {
        return fsp.access(file).then(
          () => true,
          () => false,
        );
      }

      function recordActivity(overrides: Partial<ResolvedGraderConfig> = {}) {
        config = makeConfig({ recordActivity: true, ...overrides });
        vi.mocked(resolveConfigForStep).mockResolvedValue(config);
      }

      beforeEach(async () => {
        await fsp.rm(logsDir(), { recursive: true, force: true });
      });

      it('collects nothing when the config does not record activity', async () => {
        await processor()(asJob(makeJob()));

        expect(container.snapshotWorkspace).not.toHaveBeenCalled();
        expect(container.saveActivityLog).not.toHaveBeenCalled();
        expect(run.status).toBe(GradingStatusEnum.GRADED);
        // The entity default is kept, and nothing else is written
        expect(run.activityStatus).toBe(ActivityStatusEnum.NOT_REQUESTED);
        expect(run.activityFileName).toBeUndefined();
        expect(run.activityBytes).toBeUndefined();
        expect(run.activitySummary).toBeUndefined();
        expect(await exists(logsDir())).toBe(false);
      });

      it('leaves NOT_REQUESTED on a failed untraced run too', async () => {
        graderWrites({}, result({ exitCode: 1 }));
        await expect(processor()(asJob(makeJob()))).rejects.toThrow(
          'Grader exited with code 1',
        );
        expect(run.activityStatus).toBe(ActivityStatusEnum.NOT_REQUESTED);
        expect(run.activityFileName).toBeUndefined();
      });

      it('saves the log, records its size and summarizes it with the workspace changes', async () => {
        recordActivity();
        container.snapshotWorkspace
          .mockResolvedValueOnce(BEFORE)
          .mockResolvedValueOnce(AFTER);

        await processor()(asJob(makeJob()));

        expect(container.snapshotWorkspace).toHaveBeenCalledTimes(2);
        expect(container.saveActivityLog).toHaveBeenCalledWith(savedLogPath());
        // Snapshot, run, snapshot, then save
        const order = [
          container.snapshotWorkspace.mock.invocationCallOrder[0],
          container.run.mock.invocationCallOrder[0],
          container.snapshotWorkspace.mock.invocationCallOrder[1],
          container.saveActivityLog.mock.invocationCallOrder[0],
        ];
        expect(order).toEqual([...order].sort((a, b) => a - b));

        expect(run).toMatchObject({
          status: GradingStatusEnum.GRADED,
          finalScore: 8,
          activityStatus: ActivityStatusEnum.RECORDED,
          activityFileName: 'run-100.log.gz',
          activityBytes: SAMPLE_GZ.length,
        });
        expect(run.activitySummary).toEqual({
          totalEvents: 3,
          processesStarted: 1,
          programs: [{ detail: '/usr/local/bin/node', result: '0', count: 1 }],
          network: [],
          fileOperations: [
            {
              detail: 'unlinkat teachers/secret.txt',
              result: '0',
              count: 1,
            },
          ],
          permissionChanges: [],
          securityCalls: [],
          fileOpens: [],
          workspaceChanges: [
            { path: 'out', type: 'dir', change: 'created' },
            { path: 'out/out.json', type: 'file', change: 'created' },
            { path: 'teachers/grade.js', type: 'file', change: 'modified' },
            { path: 'teachers/secret.txt', type: 'file', change: 'deleted' },
          ],
          graderFilesChanged: ['teachers/grade.js', 'teachers/secret.txt'],
          incomplete: false,
        });
        // The log stays in storage for download
        await expect(fsp.readFile(savedLogPath())).resolves.toEqual(SAMPLE_GZ);
        expect(submission.status).toBe(GradingStatusEnum.GRADED);
        expect(submission.grade).toBe(8);
      });

      it('keeps a TRUNCATED log with its summary', async () => {
        recordActivity();
        container.saveActivityLog.mockImplementation((destination) =>
          saveSampleLog(destination, ActivityStatusEnum.TRUNCATED),
        );

        await processor()(asJob(makeJob()));

        expect(run).toMatchObject({
          activityStatus: ActivityStatusEnum.TRUNCATED,
          activityFileName: 'run-100.log.gz',
          activityBytes: SAMPLE_GZ.length,
        });
        expect(run.activitySummary?.totalEvents).toBe(3);
        expect(await exists(savedLogPath())).toBe(true);
      });

      it('singles out no grader files when the grader folder is the whole workspace', async () => {
        recordActivity({ graderDir: '.' });
        container.snapshotWorkspace
          .mockResolvedValueOnce(BEFORE)
          .mockResolvedValueOnce(AFTER);

        await processor()(asJob(makeJob()));

        expect(run.activitySummary?.workspaceChanges).toHaveLength(4);
        expect(run.activitySummary?.graderFilesChanged).toEqual([]);
      });

      it.each([
        ['the first snapshot fails', null, AFTER],
        ['the second snapshot fails', BEFORE, null],
        ['a snapshot hit its limit', BEFORE, { ...AFTER, truncated: true }],
      ])(
        'marks the summary incomplete when %s',
        async (_label, before, after) => {
          recordActivity();
          container.snapshotWorkspace
            .mockResolvedValueOnce(before)
            .mockResolvedValueOnce(after);

          await processor()(asJob(makeJob()));

          expect(run.activityStatus).toBe(ActivityStatusEnum.RECORDED);
          expect(run.activitySummary?.incomplete).toBe(true);
          if (!before || !after) {
            expect(run.activitySummary?.workspaceChanges).toEqual([]);
          }
        },
      );

      it('treats a first snapshot that throws like a missing one', async () => {
        recordActivity();
        container.snapshotWorkspace
          .mockRejectedValueOnce(new Error('exec create failed'))
          .mockResolvedValueOnce(AFTER);

        await processor()(asJob(makeJob()));

        expect(run.status).toBe(GradingStatusEnum.GRADED);
        expect(run.activityStatus).toBe(ActivityStatusEnum.RECORDED);
        expect(run.activitySummary).toMatchObject({
          workspaceChanges: [],
          incomplete: true,
        });
      });

      it('saves the log for a run that failed and keeps the failure', async () => {
        recordActivity();
        graderWrites({}, result({ exitCode: 3 }));

        await expect(processor()(asJob(makeJob()))).rejects.toThrow(
          'Grader exited with code 3',
        );

        expect(run.status).toBe(GradingStatusEnum.ERROR);
        expect(run.activityStatus).toBe(ActivityStatusEnum.RECORDED);
        expect(run.activityFileName).toBe('run-100.log.gz');
        expect(await exists(savedLogPath())).toBe(true);
      });

      it('saves the log after a coreutils timeout', async () => {
        recordActivity();
        graderWrites({}, result({ exitCode: null, timedOut: true }));

        await expect(processor()(asJob(makeJob()))).rejects.toThrow(
          'Grading timed out after 30 seconds',
        );

        expect(run.activityStatus).toBe(ActivityStatusEnum.RECORDED);
      });

      it('marks the log LOST when the host killed the container', async () => {
        recordActivity();
        graderWrites(
          {},
          result({ exitCode: null, timedOut: true, hostKilled: true }),
        );

        await expect(processor()(asJob(makeJob()))).rejects.toThrow(
          'Grading timed out after 30 seconds',
        );

        expect(run.activityStatus).toBe(ActivityStatusEnum.LOST);
        expect(run.activityFileName).toBeNull();
        expect(run.activityBytes).toBeNull();
        expect(run.activitySummary).toBeNull();
        // Only the snapshot before the run; nothing is left to read afterwards
        expect(container.snapshotWorkspace).toHaveBeenCalledTimes(1);
        expect(container.saveActivityLog).not.toHaveBeenCalled();
        expect(run.errorReason).toBe('Grading timed out after 30 seconds');
      });

      it('marks the log FAILED and deletes the partial file when saving fails', async () => {
        recordActivity();
        container.saveActivityLog.mockImplementation(async (destination) => {
          await fsp.writeFile(destination, 'half a gzip');
          return { status: ActivityStatusEnum.FAILED, bytes: 11 };
        });

        await processor()(asJob(makeJob()));

        expect(run).toMatchObject({
          status: GradingStatusEnum.GRADED,
          finalScore: 8,
          activityStatus: ActivityStatusEnum.FAILED,
          activityFileName: null,
          activityBytes: null,
          activitySummary: null,
        });
        expect(await exists(savedLogPath())).toBe(false);
        expect(submission.status).toBe(GradingStatusEnum.GRADED);
        expect(submission.grade).toBe(8);
      });

      it('marks the log FAILED, logs, and deletes the file when saving throws', async () => {
        recordActivity();
        const err = new Error('(HTTP code 409) container is not running');
        container.saveActivityLog.mockImplementation(async (destination) => {
          await fsp.writeFile(destination, 'partial');
          throw err;
        });

        await processor()(asJob(makeJob()));

        expect(run.activityStatus).toBe(ActivityStatusEnum.FAILED);
        expect(run.activityFileName).toBeNull();
        expect(loggerError).toHaveBeenCalledWith(
          'Failed to save the activity log for run 100',
          err.stack,
        );
        expect(await exists(savedLogPath())).toBe(false);
        // The grade is untouched
        expect(run.status).toBe(GradingStatusEnum.GRADED);
        expect(run.errorReason).toBeNull();
        expect(submission).toMatchObject({
          status: GradingStatusEnum.GRADED,
          grade: 8,
          gradingError: null,
        });
      });

      it('marks the log FAILED when the second snapshot throws', async () => {
        recordActivity();
        container.snapshotWorkspace
          .mockResolvedValueOnce(BEFORE)
          .mockRejectedValueOnce(new Error('exec failed'));

        await processor()(asJob(makeJob()));

        expect(run.activityStatus).toBe(ActivityStatusEnum.FAILED);
        expect(container.saveActivityLog).not.toHaveBeenCalled();
        expect(run.status).toBe(GradingStatusEnum.GRADED);
      });

      it('marks the log FAILED when the logs folder cannot be created', async () => {
        recordActivity();
        // A file where the folder should be
        await fsp.writeFile(logsDir(), 'not a folder');
        try {
          await processor()(asJob(makeJob()));
        } finally {
          await fsp.rm(logsDir(), { force: true });
        }

        expect(run.activityStatus).toBe(ActivityStatusEnum.FAILED);
        expect(container.saveActivityLog).not.toHaveBeenCalled();
        expect(run.status).toBe(GradingStatusEnum.GRADED);
      });

      it('keeps FAILED when run() throws after the activity log was set up', async () => {
        recordActivity();
        const err = new GradingError(
          'The activity log could not be started, so the grader did not run',
        );
        container.run.mockRejectedValue(err);

        await expect(processor()(asJob(makeJob()))).rejects.toBe(err);

        expect(run).toMatchObject({
          status: GradingStatusEnum.ERROR,
          errorReason: err.message,
          phase: GradingRunPhaseEnum.RUN,
          activityStatus: ActivityStatusEnum.FAILED,
          activityFileName: null,
          activityBytes: null,
          activitySummary: null,
        });
        expect(container.snapshotWorkspace).toHaveBeenCalledTimes(1);
        expect(container.saveActivityLog).not.toHaveBeenCalled();
      });

      it('leaves NOT_REQUESTED when the run never got past prepare', async () => {
        recordActivity();
        const err = new GradingError('The submission is not a valid zip file');
        container.prepare.mockRejectedValue(err);

        await expect(processor()(asJob(makeJob()))).rejects.toBe(err);

        expect(run.activityStatus).toBe(ActivityStatusEnum.NOT_REQUESTED);
        expect(run.activityFileName).toBeUndefined();
        expect(container.snapshotWorkspace).not.toHaveBeenCalled();
        expect(container.saveActivityLog).not.toHaveBeenCalled();
      });

      it('uses the retry run id for the file name of a crash retry', async () => {
        recordActivity();
        run.status = GradingStatusEnum.RUNNING;

        await processor()(asJob(makeJob()));

        const retry = em.runs[1];
        expect(retry.activityFileName).toBe(`run-${retry.id}.log.gz`);
        expect(container.saveActivityLog).toHaveBeenCalledWith(
          savedLogPath(retry.id),
        );
        // The crashed run is closed without an activity log of its own
        expect(run.activityStatus).toBe(ActivityStatusEnum.NOT_REQUESTED);
      });
    });
  });

  describe('failed event', () => {
    let submission: Submission;
    let run: GradingRun;

    beforeEach(() => {
      submission = em.addSubmission(
        makeSubmission({ status: GradingStatusEnum.RUNNING }),
      );
      run = em.addRun(submission, { status: GradingStatusEnum.RUNNING });
      worker.onModuleInit();
    });

    it('logs expected grading failures as warnings, not errors', async () => {
      handler('failed')(
        makeJob(),
        new GradingError('Grader exited with code 1'),
      );
      await flushPromises();

      expect(loggerWarn).toHaveBeenCalledWith(
        'Job job-1 failed: Grader exited with code 1',
      );
      expect(loggerError).not.toHaveBeenCalled();
    });

    it('marks an unfinished submission and its open run as errored', async () => {
      const err = new Error('job stalled more than allowable limit');
      handler('failed')(makeJob(), err);
      await flushPromises();

      expect(loggerError).toHaveBeenCalledWith('Job job-1 failed', err.stack);
      expect(submission.status).toBe(GradingStatusEnum.ERROR);
      expect(submission.gradingError).toBe(
        'Grading job failed before it could finish',
      );
      expect(run.status).toBe(GradingStatusEnum.ERROR);
      expect(run.errorReason).toBe('Grading job failed before it could finish');
      expect(run.errorDetail).toBe(err.stack);
      expect(run.phase).toBeNull();
    });

    it('leaves a submission that already finished alone', async () => {
      submission.status = GradingStatusEnum.ERROR;
      submission.gradingError = 'Grader exited with code 1';
      handler('failed')(
        makeJob(),
        new GradingError('Grader exited with code 1'),
      );
      await flushPromises();

      expect(submission.gradingError).toBe('Grader exited with code 1');
      expect(em.flush).not.toHaveBeenCalled();
    });

    it('leaves the submission of a stale job alone', async () => {
      handler('failed')(makeJob(), new StaleGradingJobError('stale'));
      await flushPromises();
      expect(em.findOne).not.toHaveBeenCalled();
      expect(submission.status).toBe(GradingStatusEnum.RUNNING);
    });

    it("closes a stale job's run if it is still queued, so it can't linger", async () => {
      run.status = GradingStatusEnum.QUEUED;
      handler('failed')(makeJob(), new StaleGradingJobError('moved on'));
      await flushPromises();

      expect(em.nativeUpdate).toHaveBeenCalledWith(
        GradingRun,
        { id: 100, status: GradingStatusEnum.QUEUED },
        expect.objectContaining({ status: GradingStatusEnum.ERROR }),
      );
      expect(run).toMatchObject({
        status: GradingStatusEnum.ERROR,
        errorReason: 'This run was skipped because its submission had moved on',
        errorDetail: 'moved on',
      });
      expect(run.finishedAt).toBeInstanceOf(Date);
    });

    it("leaves a stale job's run alone once it is no longer queued", async () => {
      handler('failed')(makeJob(), new StaleGradingJobError('moved on'));
      await flushPromises();
      expect(run.status).toBe(GradingStatusEnum.RUNNING);
    });

    it('does not close any run for a stale job queued before runs existed', async () => {
      handler('failed')(
        makeJob({ runId: undefined }),
        new StaleGradingJobError('stale'),
      );
      await flushPromises();
      expect(em.nativeUpdate).not.toHaveBeenCalled();
    });

    it('logs instead of throwing when a skipped run cannot be closed', async () => {
      const dbErr = new Error('db down');
      em.nativeUpdate.mockRejectedValueOnce(dbErr);
      handler('failed')(makeJob(), new StaleGradingJobError('stale'));
      await flushPromises();
      expect(loggerError).toHaveBeenCalledWith(
        'Failed to close skipped run 100',
        dbErr.stack,
      );
    });

    it('ignores a failure without a job', async () => {
      handler('failed')(undefined, new Error('lost'));
      await flushPromises();
      expect(loggerError).toHaveBeenCalledWith(
        'A grading job failed',
        expect.any(String),
      );
      expect(em.findOne).not.toHaveBeenCalled();
    });

    it('logs instead of throwing when the database is unavailable', async () => {
      const dbErr = new Error('db down');
      em.findOne.mockRejectedValueOnce(dbErr);
      handler('failed')(makeJob(), new Error('stalled'));
      await flushPromises();
      expect(loggerError).toHaveBeenCalledWith(
        `Failed to mark submission ${SUBMISSION_ID} as errored`,
        dbErr.stack,
      );
    });
  });

  describe('building grader images on bootstrap', () => {
    it('starts building the images without waiting for them', async () => {
      let finishBuild: () => void = () => undefined;
      h.warmGraderImages.mockReturnValueOnce(
        new Promise<void>((resolve) => (finishBuild = resolve)),
      );

      // Resolves even though the build is still going
      await worker.onApplicationBootstrap();

      expect(h.warmGraderImages).toHaveBeenCalledTimes(1);
      finishBuild();
    });

    it('logs a failed build instead of failing startup', async () => {
      const error = loggerError;
      h.warmGraderImages.mockRejectedValueOnce(new Error('no network'));

      await worker.onApplicationBootstrap();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(error).toHaveBeenCalledWith(
        'Failed to build grader images',
        expect.stringContaining('no network'),
      );
    });
  });

  describe('cleaning up old activity logs on bootstrap', () => {
    it('starts removing orphaned logs with a forked EntityManager, without waiting', async () => {
      let finishCleanup: (removed: number) => void = () => undefined;
      vi.mocked(removeOrphanedActivityLogs).mockReturnValueOnce(
        new Promise<number>((resolve) => (finishCleanup = resolve)),
      );

      await worker.onApplicationBootstrap();

      expect(removeOrphanedActivityLogs).toHaveBeenCalledTimes(1);
      expect(removeOrphanedActivityLogs).toHaveBeenCalledWith(em);
      expect(em.fork).toHaveBeenCalled();
      finishCleanup(0);
    });

    it('logs a failed cleanup instead of failing startup', async () => {
      const err = new Error('EACCES: permission denied');
      vi.mocked(removeOrphanedActivityLogs).mockRejectedValueOnce(err);

      await expect(worker.onApplicationBootstrap()).resolves.toBeUndefined();
      await flushPromises();

      expect(loggerError).toHaveBeenCalledWith(
        'Failed to clean up old activity logs',
        err.stack,
      );
    });
  });

  describe('recovering orphaned submissions on bootstrap', () => {
    it('does not query the queue when nothing is unfinished', async () => {
      await worker.onApplicationBootstrap();
      expect(queue.getJobs).not.toHaveBeenCalled();
    });

    it('only looks at submissions queued before the grace period', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-09-30T12:00:00Z'));
      await worker.onApplicationBootstrap();
      expect(em.find).toHaveBeenCalledWith(Submission, {
        status: {
          $in: [GradingStatusEnum.QUEUED, GradingStatusEnum.RUNNING],
        },
        gradingQueuedAt: { $lt: new Date('2026-09-30T11:59:00Z') },
      });
    });

    it('marks submissions without a queued job as errored and leaves the rest', async () => {
      const orphan = em.addSubmission(makeSubmission({ id: 1 }));
      const orphanRun = em.addRun(orphan, { id: 10 });
      const queued = em.addSubmission(
        makeSubmission({ id: 2, status: GradingStatusEnum.RUNNING }),
      );
      const queuedRun = em.addRun(queued, {
        id: 20,
        status: GradingStatusEnum.RUNNING,
      });
      em.addSubmission(
        makeSubmission({ id: 3, status: GradingStatusEnum.GRADED }),
      );
      queue.getJobs.mockResolvedValue([
        undefined,
        { data: undefined },
        { data: { submissionId: 2 } },
      ]);

      await worker.onApplicationBootstrap();

      expect(queue.getJobs).toHaveBeenCalledWith([
        'active',
        'waiting',
        'delayed',
        'prioritized',
        'paused',
      ]);
      expect(orphan.status).toBe(GradingStatusEnum.ERROR);
      expect(orphan.gradingError).toBe(
        'Grading was interrupted before it finished',
      );
      expect(orphanRun.status).toBe(GradingStatusEnum.ERROR);
      expect(orphanRun.errorDetail).toBe(
        'No job for this run was left in the queue (the job was removed or Redis was cleared).',
      );
      expect(queued.status).toBe(GradingStatusEnum.RUNNING);
      expect(queuedRun.status).toBe(GradingStatusEnum.RUNNING);
      expect(loggerWarn).toHaveBeenCalledWith(
        'Submission 1 was QUEUED with no grading job; marking it as errored',
      );
      expect(loggerWarn).toHaveBeenCalledTimes(1);
    });

    it('leaves a submission whose job finished meanwhile', async () => {
      const submission = em.addSubmission(makeSubmission({ id: 1 }));
      em.refresh.mockImplementationOnce((entity) => {
        submission.status = GradingStatusEnum.GRADED;
        return Promise.resolve(entity);
      });
      queue.getJobs.mockResolvedValue([]);

      await worker.recoverOrphanedSubmissions();

      expect(submission.status).toBe(GradingStatusEnum.GRADED);
      expect(loggerWarn).not.toHaveBeenCalled();
    });

    it('logs instead of failing startup when recovery fails', async () => {
      em.addSubmission(makeSubmission());
      const err = new Error('redis offline');
      queue.getJobs.mockRejectedValue(err);
      await expect(worker.onApplicationBootstrap()).resolves.toBeUndefined();
      expect(loggerError).toHaveBeenCalledWith(
        'Failed to recover orphaned grading submissions',
        err.stack,
      );
    });
  });

  describe('applyGrade', () => {
    it('throws when the submission does not exist', async () => {
      await expect(worker.applyGrade(404, 5, '')).rejects.toThrow(
        'Submission with id 404 not found',
      );
    });

    it('uses the injected EntityManager and leaves runs alone without a record', async () => {
      const submission = em.addSubmission(makeSubmission());
      const run = em.addRun(submission);

      await worker.applyGrade(SUBMISSION_ID, 7, '<b>hi</b>');

      expect(submission).toMatchObject({
        grade: 7,
        feedback_html: '<b>hi</b>',
        status: GradingStatusEnum.GRADED,
      });
      expect(run.status).toBe(GradingStatusEnum.QUEUED);
      expect(em.fork).not.toHaveBeenCalled();
      expect(em.flush).toHaveBeenCalledTimes(1);
    });

    it('checks whether the grade was the last one of the assignment', async () => {
      notifyAssignmentGraded.mockClear();
      em.addSubmission(makeSubmission());

      await worker.applyGrade(SUBMISSION_ID, 7, '');
      expect(notifyAssignmentGraded).toHaveBeenCalledExactlyOnceWith(31, 41);
    });
  });

  describe('applyError', () => {
    it('does nothing when the submission does not exist', async () => {
      await worker.applyError(404, 'reason');
      expect(em.flush).not.toHaveBeenCalled();
      expect(stepCompletion.evaluateStepCompletion).not.toHaveBeenCalled();
    });

    it('closes the latest unfinished run when none is given', async () => {
      const submission = em.addSubmission(makeSubmission());
      const old = em.addRun(submission, {
        id: 1,
        runNumber: 1,
        status: GradingStatusEnum.QUEUED,
      });
      const latest = em.addRun(submission, {
        id: 2,
        runNumber: 2,
        status: GradingStatusEnum.RUNNING,
      });

      await worker.applyError(SUBMISSION_ID, 'Teacher cancelled');
      expect(notifyGradingFailed).toHaveBeenCalledWith(SUBMISSION_ID);

      expect(latest.status).toBe(GradingStatusEnum.ERROR);
      expect(latest.errorReason).toBe('Teacher cancelled');
      expect(latest.errorDetail).toBeNull();
      expect(old.status).toBe(GradingStatusEnum.QUEUED);
      expect(submission.status).toBe(GradingStatusEnum.ERROR);
    });

    it('only updates the submission when it has no unfinished run', async () => {
      const submission = em.addSubmission(makeSubmission());
      const done = em.addRun(submission, { status: GradingStatusEnum.GRADED });

      await worker.applyError(SUBMISSION_ID, 'reason');

      expect(submission.status).toBe(GradingStatusEnum.ERROR);
      expect(done.status).toBe(GradingStatusEnum.GRADED);
      expect(em.flush).toHaveBeenCalledTimes(1);
    });
  });
});
