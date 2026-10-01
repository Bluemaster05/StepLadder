import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import type { Job } from 'bullmq';
import type { EntityManager } from '@mikro-orm/postgresql';
import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  vi,
  type MockInstance,
} from 'vitest';
import { GradingWorker } from './grading-worker.service';
import type { StepCompletionService } from './step-completion.service';
import type { GradingQueueService } from './grading-queue.service';
import type { GradingJobData } from './types/GradingJobData';
import { Submission } from './entities/submission.entity';
import { Solution } from './entities/solution.entity';
import { Step } from '../steps/entities/step.entity';
import { GradingRun } from '../grading-runs/entities/grading-run.entity';
import { GradingStatusEnum } from './enums/gradingStatus.enum';
import { GradingRunPhaseEnum } from '../grading-runs/enums/gradingRunPhase.enum';
import { GradingRunTriggerEnum } from '../grading-runs/enums/gradingRunTrigger.enum';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import { NetworkAccessEnum } from '../grader-configs/enums/networkAccess.enum';
import type { ResolvedGraderConfig } from '../grader-configs/graderConfigStore';
import { GradingError, StaleGradingJobError } from './gradingError';
import { runContainer, type ContainerResult } from './dockerRunner';
import { getJobDir, prepareWorkspace } from './prepareWorkspace';
import { cleanupWorkspace } from './cleanupWorkspace';
import { resolveConfigForStep } from '../grader-configs/graderConfigStore';
import { createQueuedRun } from '../grading-runs/createQueuedRun';

type Processor = (job: Job<GradingJobData>) => Promise<unknown>;
type Listener = (...args: unknown[]) => void;

const h = vi.hoisted(() => {
  class FakeWorker {
    static instances: FakeWorker[] = [];
    static failNextConstruction: Error | null = null;
    readonly handlers = new Map<string, (...args: unknown[]) => void>();
    readonly close = vi.fn(async () => {});
    constructor(
      readonly name: string,
      readonly processor: unknown,
      readonly opts: unknown,
    ) {
      if (FakeWorker.failNextConstruction) {
        const err = FakeWorker.failNextConstruction;
        FakeWorker.failNextConstruction = null;
        throw err;
      }
      FakeWorker.instances.push(this);
    }
    on(event: string, handler: (...args: unknown[]) => void) {
      this.handlers.set(event, handler);
      return this;
    }
  }
  return { FakeWorker };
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

vi.mock('./dockerRunner', () => ({ runContainer: vi.fn() }));
vi.mock('./prepareWorkspace', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./prepareWorkspace')>()),
  prepareWorkspace: vi.fn(),
  getJobDir: vi.fn(),
}));
vi.mock('./cleanupWorkspace', () => ({ cleanupWorkspace: vi.fn() }));
vi.mock('../grader-configs/graderConfigStore', () => ({
  resolveConfigForStep: vi.fn(),
}));
vi.mock('../grading-runs/createQueuedRun', () => ({
  createQueuedRun: vi.fn(),
}));

const STEP_ID = 3;
const SUBMISSION_ID = 11;
const WORKER_ID = `${os.hostname()}:${process.pid}`;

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
    ...overrides,
  };
}

function makeSubmission(overrides: Partial<Submission> = {}): Submission {
  const step = Object.assign(new Step(), { id: STEP_ID, points: 10 });
  const solution = Object.assign(new Solution(), { id: 21, step });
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
    ...overrides,
  };
}

interface FakeJob {
  id?: string;
  data: GradingJobData;
  attemptsMade: number;
  opts: { attempts?: number };
  updateData: ReturnType<typeof vi.fn>;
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
  };
}

function asJob(job: FakeJob): Job<GradingJobData> {
  return job as unknown as Job<GradingJobData>;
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
  flush = vi.fn(async () => {});

  find = vi.fn(async (entity: unknown, where: Where) => {
    if (entity !== Submission) return [];
    const statuses = statusFilter(where) ?? [];
    return this.submissions.filter((s) => statuses.includes(s.status));
  });

  findOne = vi.fn(async (entity: unknown, where: Where) => {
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
  });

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
  let queue: { getJobs: ReturnType<typeof vi.fn> };
  let worker: GradingWorker;
  let jobDir: string;
  let config: ResolvedGraderConfig;
  let consoleError: MockInstance<typeof console.error>;
  let consoleWarn: MockInstance<typeof console.warn>;
  let consoleLog: MockInstance<typeof console.log>;

  function createWorker() {
    return new GradingWorker(
      em as unknown as EntityManager,
      stepCompletion as unknown as StepCompletionService,
      { queue } as unknown as GradingQueueService,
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
    return (job) => Promise.resolve(fn(job));
  }

  function handler(event: string): Listener {
    const fn = currentWorker().handlers.get(event);
    if (!fn) throw new Error(`No ${event} handler`);
    return fn;
  }

  /** Make the fake container "write" files into the job folder before finishing. */
  function graderWrites(
    files: Record<string, string | Buffer>,
    containerResult: ContainerResult = result(),
  ) {
    vi.mocked(runContainer).mockImplementation(async (dir) => {
      for (const [rel, data] of Object.entries(files)) {
        const target = path.join(dir, rel);
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.writeFile(target, data);
      }
      return containerResult;
    });
  }

  function output(score: unknown, feedbackHtml: unknown = '<p>ok</p>') {
    return { 'out/out.json': JSON.stringify({ score, feedbackHtml }) };
  }

  beforeEach(async () => {
    vi.clearAllMocks();
    h.FakeWorker.instances = [];
    em = new FakeEntityManager();
    stepCompletion = { evaluateStepCompletion: vi.fn(async () => true) };
    queue = { getJobs: vi.fn(async () => []) };
    worker = createWorker();

    jobDir = await fs.mkdtemp(path.join(os.tmpdir(), 'worker-spec-'));
    config = makeConfig();
    vi.mocked(getJobDir).mockReturnValue(jobDir);
    vi.mocked(resolveConfigForStep).mockResolvedValue(config);
    vi.mocked(prepareWorkspace).mockResolvedValue(jobDir);
    vi.mocked(cleanupWorkspace).mockResolvedValue(undefined);
    vi.mocked(createQueuedRun).mockImplementation(
      async (_em, submission, trigger) => {
        const run = makeRun({
          id: 200 + em.runs.length,
          runNumber: em.runs.length + 1,
          submission,
          trigger,
        });
        em.runs.push(run);
        return run;
      },
    );
    graderWrites(output(8));

    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    consoleError.mockRestore();
    consoleWarn.mockRestore();
    consoleLog.mockRestore();
    await fs.rm(jobDir, { recursive: true, force: true });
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
      expect(consoleError).toHaveBeenCalledWith(
        'Failed to initialize GradingWorker:',
        err,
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
      expect(consoleError).toHaveBeenCalledWith('Worker error:', err);
      expect(consoleLog).toHaveBeenCalledWith('Job job-9 completed');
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
        expect(runContainer).not.toHaveBeenCalled();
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
        vi.mocked(resolveConfigForStep).mockImplementation(async () => {
          seen.submission = submission.status;
          seen.run = run.status;
          return config;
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
          expect(runContainer).not.toHaveBeenCalled();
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
          type: SubmissionTypeEnum.FileUpload,
          content: 'upload-abc.zip',
          graderFileName: 'grader-xyz.zip',
          totalPoints: 10,
          config,
        });
        expect(runContainer).toHaveBeenCalledWith(jobDir, config);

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
        expect(cleanupWorkspace).toHaveBeenCalledWith(jobDir);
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

      it('caps a large report', async () => {
        config = makeConfig({ reportFilePath: 'report.txt' });
        vi.mocked(resolveConfigForStep).mockResolvedValue(config);
        graderWrites({
          ...output(5),
          'report.txt': Buffer.alloc(256 * 1024 + 5, 'r'),
        });

        await processor()(asJob(makeJob()));

        expect(run.report).toHaveLength(256 * 1024);
        expect(run.reportTruncated).toBe(true);
      });

      it('leaves the report empty when the grader did not write one', async () => {
        config = makeConfig({ reportFilePath: 'out/report.md' });
        vi.mocked(resolveConfigForStep).mockResolvedValue(config);

        await processor()(asJob(makeJob()));

        expect(run.report).toBeNull();
        expect(submission.status).toBe(GradingStatusEnum.GRADED);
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
        expect(consoleError).toHaveBeenCalledWith(
          'Error evaluating step completion after auto-grade:',
          err,
        );
      });
    });

    describe('grading failures', () => {
      async function expectFailure(
        expected: { reason: string; phase: GradingRunPhaseEnum | null },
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
        expect(cleanupWorkspace).toHaveBeenCalledWith(jobDir);
      }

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

      it('reports a non-zero exit code and still saves the report', async () => {
        config = makeConfig({ reportFilePath: 'report.txt' });
        vi.mocked(resolveConfigForStep).mockResolvedValue(config);
        graderWrites(
          { 'report.txt': 'tests failed: 3' },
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
        });
      });

      it('reports a missing output file during READ_OUTPUT', async () => {
        graderWrites({});
        await expectFailure({
          reason: 'Grader did not write out/out.json',
          phase: GradingRunPhaseEnum.READ_OUTPUT,
        });
        expect(run.errorDetail).toMatch(
          /^Grader did not write out\/out.json\nCaused by: ENOENT/,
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
          reason:
            'Could not prepare the grading workspace (the submission or grading file is missing or unreadable)',
          phase: GradingRunPhaseEnum.PREPARE,
        });
        expect(run.errorDetail).toContain(
          'Caused by: ENOENT: grader zip missing',
        );
        expect(runContainer).not.toHaveBeenCalled();
      });

      it('passes a GradingError from the runner straight through', async () => {
        const err = new GradingError(
          'The grader image "x" is no longer approved',
        );
        vi.mocked(runContainer).mockRejectedValue(err);
        await expectFailure(
          {
            reason: 'The grader image "x" is no longer approved',
            phase: GradingRunPhaseEnum.RUN,
          },
          err,
        );
        expect(run.errorDetail).toBe(err.message);
      });

      it('hides the message of an unexpected error but keeps its stack for staff', async () => {
        const err = new Error('connect ECONNREFUSED 10.0.0.5:5432');
        vi.mocked(resolveConfigForStep).mockRejectedValue(err);
        await expectFailure(
          {
            reason: 'An unexpected error occurred while grading',
            phase: GradingRunPhaseEnum.PREPARE,
          },
          err,
        );
        expect(run.errorDetail).toBe(err.stack);
        expect(run.configSnapshot ?? null).toBeNull();
      });

      it('uses the message when an unexpected error has no stack', async () => {
        const err = new Error('no stack here');
        err.stack = undefined;
        vi.mocked(runContainer).mockRejectedValue(err);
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
        vi.mocked(runContainer).mockRejectedValue('docker went away');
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
        vi.mocked(runContainer).mockRejectedValue(err);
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
        vi.mocked(runContainer).mockRejectedValue(err);
        await expectFailure(
          { reason: 'Run failed', phase: GradingRunPhaseEnum.RUN },
          err,
        );
        expect(run.errorDetail).toBe('Run failed\nCaused by: unknown cause');
      });

      it('caps the stored error detail', async () => {
        const err = new GradingError('x'.repeat(20 * 1024));
        vi.mocked(runContainer).mockRejectedValue(err);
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
        expect(consoleError).toHaveBeenCalledWith(
          'Error evaluating step completion after grading error:',
          err,
        );
      });

      it('still cleans up when recording the error fails', async () => {
        graderWrites({}, result({ exitCode: 1 }));
        const dbErr = new Error('db down');
        // First flush starts the run, second saves the config snapshot
        em.flush
          .mockResolvedValueOnce(undefined)
          .mockResolvedValueOnce(undefined)
          .mockRejectedValueOnce(dbErr);

        await expect(processor()(asJob(makeJob()))).rejects.toBe(dbErr);
        expect(cleanupWorkspace).toHaveBeenCalledWith(jobDir);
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
        expect(runContainer).toHaveBeenCalledTimes(1);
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

    it('marks an unfinished submission and its open run as errored', async () => {
      const err = new Error('job stalled more than allowable limit');
      handler('failed')(makeJob(), err);
      await flushPromises();

      expect(consoleError).toHaveBeenCalledWith('Job job-1 failed:', err);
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

    it('ignores stale jobs', async () => {
      handler('failed')(makeJob(), new StaleGradingJobError('stale'));
      await flushPromises();
      expect(em.findOne).not.toHaveBeenCalled();
      expect(submission.status).toBe(GradingStatusEnum.RUNNING);
    });

    it('ignores a failure without a job', async () => {
      handler('failed')(undefined, new Error('lost'));
      await flushPromises();
      expect(consoleError).toHaveBeenCalledWith(
        'Job undefined failed:',
        expect.any(Error),
      );
      expect(em.findOne).not.toHaveBeenCalled();
    });

    it('logs instead of throwing when the database is unavailable', async () => {
      const dbErr = new Error('db down');
      em.findOne.mockRejectedValueOnce(dbErr);
      handler('failed')(makeJob(), new Error('stalled'));
      await flushPromises();
      expect(consoleError).toHaveBeenCalledWith(
        `Failed to mark submission ${SUBMISSION_ID} as errored:`,
        dbErr,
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
        'No job for this run was left in the queue when a worker started (the job was removed or Redis was cleared).',
      );
      expect(queued.status).toBe(GradingStatusEnum.RUNNING);
      expect(queuedRun.status).toBe(GradingStatusEnum.RUNNING);
      expect(consoleWarn).toHaveBeenCalledWith(
        'Submission 1 was QUEUED with no grading job; marking it as errored',
      );
      expect(consoleWarn).toHaveBeenCalledTimes(1);
    });

    it('logs instead of failing startup when recovery fails', async () => {
      em.addSubmission(makeSubmission());
      const err = new Error('redis offline');
      queue.getJobs.mockRejectedValue(err);
      await expect(worker.onApplicationBootstrap()).resolves.toBeUndefined();
      expect(consoleError).toHaveBeenCalledWith(
        'Failed to recover orphaned grading submissions:',
        err,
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
