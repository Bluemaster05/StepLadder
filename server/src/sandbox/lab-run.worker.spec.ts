import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Job } from 'bullmq';
import { LabRunWorker } from './lab-run.worker';
import { stub } from '../test-utils/stub';
import type { EntityManager } from '@mikro-orm/postgresql';
import type { GraderImageBuilder } from '../grader-images/graderImageBuilder';
import type { LabRunQueueService } from '../labs/lab-run-queue.service';
import type { LabRunJobData } from '../labs/types/LabRunJobData';
import { GradingStatusEnum } from '../submissions/enums/gradingStatus.enum';
import { GradingError } from '../submissions/gradingError';
import { LabSampleKindEnum } from '../labs/enums/labSampleKind.enum';
import { NetworkAccessEnum } from '../grader-configs/enums/networkAccess.enum';
import { graderFingerprint } from '../grader-configs/graderCheck';
import { findSharedCode } from './graderCheck';
import { runGrader } from '../submissions/runGrader';
import { prepareJobFiles } from '../submissions/prepareWorkspace';
import { GradingRunPhaseEnum } from '../grading-runs/enums/gradingRunPhase.enum';

vi.mock('bullmq', async (importOriginal) => ({
  ...(await importOriginal<typeof import('bullmq')>()),
  Worker: vi.fn(),
}));
vi.mock('@mikro-orm/postgresql', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@mikro-orm/postgresql')>()),
  wrap: <T extends object>(entity: T) => ({
    assign: (data: Partial<T>) => Object.assign(entity, data),
  }),
}));
vi.mock('../submissions/runGrader', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../submissions/runGrader')>()),
  runGrader: vi.fn(),
}));
vi.mock('../submissions/prepareWorkspace', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../submissions/prepareWorkspace')>()),
  prepareJobFiles: vi.fn(),
}));
vi.mock('../grader-images/graderImageRows', () => ({
  gradingFileSha256: vi.fn(() => Promise.resolve('zip-sha')),
}));
vi.mock('./graderCheck', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./graderCheck')>()),
  findSharedCode: vi.fn(),
}));
vi.mock('../submissions/cleanupWorkspace', () => ({
  cleanupWorkspace: vi.fn(),
}));
vi.mock('../grader-configs/graderConfigStore', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../grader-configs/graderConfigStore')
  >()),
  getPlatformSettings: vi.fn(() =>
    Promise.resolve({
      maxGraderTimeoutSeconds: 600,
      maxGraderMemoryMb: 2048,
      maxBuildSeconds: 900,
    }),
  ),
}));

const settings = {
  image: 'node:20-bullseye',
  networkAccess: NetworkAccessEnum.NONE,
  timeoutSeconds: 30,
  memoryMb: 256,
  inputFilePath: 'teachers/assignment.json',
  outputFilePath: 'out/out.json',
  reportFilePath: null,
  studentDir: 'student',
  graderDir: 'teachers',
  textAnswerFileName: 'answer.txt',
  setupCommand: null,
  command: 'bash teachers/run.sh',
  workingDir: '.',
  unwrapSingleFolder: true,
  recordActivity: false,
  recordFileOpens: false,
};

function makeRun(overrides: Record<string, unknown> = {}) {
  return {
    id: 7,
    status: GradingStatusEnum.QUEUED,
    lab: {
      id: 3,
      name: 'Lab',
      settings: settings as Record<string, unknown>,
      buildCommand: null,
      totalPoints: 10,
      graderFileName: 'lab-3_1.zip',
    },
    sample: {
      id: 11,
      kind: LabSampleKindEnum.TEXT,
      textContent: 'hi',
    },
    ...overrides,
  };
}

describe('LabRunWorker.process', () => {
  let run: ReturnType<typeof makeRun>;
  let em: {
    findOne: ReturnType<typeof vi.fn>;
    find: ReturnType<typeof vi.fn>;
    flush: ReturnType<typeof vi.fn>;
    nativeDelete: ReturnType<typeof vi.fn>;
    nativeUpdate: ReturnType<typeof vi.fn>;
    fork: () => unknown;
    count: ReturnType<typeof vi.fn>;
  };
  let imageBuilder: {
    isImagePending: ReturnType<typeof vi.fn>;
    imageForRun: ReturnType<typeof vi.fn>;
    layerImages: ReturnType<typeof vi.fn>;
  };
  let worker: LabRunWorker;
  const job = stub<Job<LabRunJobData>>({ data: { runId: 7 } });

  beforeEach(() => {
    vi.clearAllMocks();
    run = makeRun();
    em = {
      findOne: vi.fn(() => Promise.resolve(run)),
      find: vi.fn(() => Promise.resolve([])),
      flush: vi.fn(() => Promise.resolve(undefined)),
      nativeDelete: vi.fn(() => Promise.resolve(0)),
      nativeUpdate: vi.fn(() => Promise.resolve(1)),
      fork: () => em,
      count: vi.fn(() => Promise.resolve(1)),
    };
    imageBuilder = {
      isImagePending: vi.fn(() => Promise.resolve(false)),
      imageForRun: vi.fn(() =>
        Promise.resolve({ tag: 'img', graderBaked: false, build: null }),
      ),
      layerImages: vi.fn(() =>
        Promise.resolve({
          platformTag: 'platform',
          setupTag: null,
          graderTag: 'grader',
          runImage: { tag: 'grader', graderBaked: true },
        }),
      ),
    };
    worker = new LabRunWorker(
      stub<EntityManager>({ fork: () => stub<EntityManager>(em) }),
      stub<GraderImageBuilder>(imageBuilder),
      stub<LabRunQueueService>({}),
    );
    vi.mocked(prepareJobFiles).mockResolvedValue({
      jobDir: '/tmp/x',
      graderZip: '/g.zip',
      studentZip: null,
      studentFile: null,
      hasTextAnswer: true,
    });
  });

  it('grades the sample and records the result', async () => {
    vi.mocked(runGrader).mockImplementation(({ outcome }) => {
      Object.assign(outcome, { exitCode: 0, stdout: 'ok', phase: null });
      return Promise.resolve({
        score: 8,
        feedbackHtml: '<p>good</p><script>x</script>',
      });
    });

    await worker.process(job, 'token');

    expect(prepareJobFiles).toHaveBeenCalledWith(
      expect.objectContaining({
        answer: { kind: 'text', content: 'hi' },
        totalPoints: 10,
      }),
    );
    expect(run).toMatchObject({
      status: GradingStatusEnum.GRADED,
      score: 8,
      feedbackHtml: '<p>good</p>',
      stdout: 'ok',
      exitCode: 0,
      imageTag: 'img',
    });
    expect(run).toHaveProperty('configSnapshot.name', 'Playground: Lab');
    expect(run).toHaveProperty('configSnapshot.timeoutSeconds', 30);
  });

  it('records a grading failure where it happened', async () => {
    vi.mocked(runGrader).mockImplementation(({ outcome }) => {
      Object.assign(outcome, { phase: GradingRunPhaseEnum.RUN, exitCode: 2 });
      return Promise.reject(new GradingError('Grader exited with code 2'));
    });

    await worker.process(job, 'token');

    expect(run).toMatchObject({
      status: GradingStatusEnum.ERROR,
      phase: GradingRunPhaseEnum.RUN,
      exitCode: 2,
      errorReason: 'Grader exited with code 2',
    });
  });

  it('fails a lab with no grader without starting a container', async () => {
    run.lab.graderFileName = null as unknown as string;

    await worker.process(job, 'token');

    expect(runGrader).not.toHaveBeenCalled();
    expect(run).toMatchObject({
      status: GradingStatusEnum.ERROR,
      errorReason: 'The lab has no grader zip',
    });
  });

  it('skips a run that already finished', async () => {
    run.status = GradingStatusEnum.GRADED;
    await worker.process(job, 'token');
    expect(runGrader).not.toHaveBeenCalled();
  });

  it('runs in one container unless asked', async () => {
    vi.mocked(runGrader).mockResolvedValue({ score: 1, feedbackHtml: '' });
    await worker.process(job, 'token');
    expect(vi.mocked(runGrader).mock.calls[0][0].studentImage).toBeUndefined();
    expect(em.nativeUpdate).not.toHaveBeenCalled();
  });

  it('gives an isolated run a student image without the grader', async () => {
    Object.assign(run, { isolated: true });
    vi.mocked(runGrader).mockResolvedValue({ score: 1, feedbackHtml: '' });
    await worker.process(job, 'token');
    expect(prepareJobFiles).toHaveBeenCalledWith(
      expect.objectContaining({ isolated: true }),
    );
    expect(vi.mocked(runGrader).mock.calls[0][0].studentImage).toEqual({
      tag: 'platform',
      graderBaked: false,
    });
    // Only a check leaves a result on the lab
    expect(em.nativeUpdate).not.toHaveBeenCalled();
  });

  describe('a grader check', () => {
    const saved = () => em.nativeUpdate.mock.calls[0]?.[2]?.graderCheck;

    beforeEach(() => {
      Object.assign(run, { isolated: true, isCheck: true });
      Object.assign(run.sample, { name: 'Full credit' });
      run.lab.settings = { ...settings, shareSubmission: true };
      vi.mocked(runGrader).mockResolvedValue({ score: 10, feedbackHtml: '' });
      vi.mocked(findSharedCode).mockResolvedValue({
        problem: null,
        notCovered: [],
        notCoveredCount: 0,
      });
    });

    it('passes with full credit and no shared code run', async () => {
      await worker.process(job, 'token');
      expect(saved()).toMatchObject({
        passed: true,
        problems: [],
        runId: 7,
        sampleName: 'Full credit',
        graderFileName: 'lab-3_1.zip',
        confirmation: null,
        fingerprint: graderFingerprint('zip-sha', null, {
          ...settings,
          shareSubmission: true,
        }),
      });
      expect(run.status).toBe(GradingStatusEnum.GRADED);
    });

    it('takes extra credit as full credit', async () => {
      vi.mocked(runGrader).mockResolvedValue({ score: 12, feedbackHtml: '' });
      await worker.process(job, 'token');
      expect(saved()).toMatchObject({ passed: true });
    });

    it('fails when the sample loses points, without looking further', async () => {
      vi.mocked(runGrader).mockResolvedValue({ score: 9.5, feedbackHtml: '' });
      await worker.process(job, 'token');
      expect(saved()).toMatchObject({
        passed: false,
        problems: [expect.stringContaining('9.5 of 10 points')],
      });
      expect(findSharedCode).not.toHaveBeenCalled();
    });

    it('fails when the grader fails', async () => {
      vi.mocked(runGrader).mockRejectedValue(
        new GradingError('Grader exited with code 1'),
      );
      await worker.process(job, 'token');
      expect(saved()).toMatchObject({
        passed: false,
        problems: ['Grader exited with code 1'],
      });
    });

    it('fails when shared code runs, though the sample got full credit', async () => {
      vi.mocked(findSharedCode).mockResolvedValue({
        problem: 'It ran',
        notCovered: ['main.go'],
        notCoveredCount: 1,
      });
      await worker.process(job, 'token');
      expect(saved()).toMatchObject({
        passed: false,
        problems: ['It ran'],
        notCovered: ['main.go'],
      });
      expect(run).toMatchObject({ status: GradingStatusEnum.GRADED });
    });

    it('doesn’t pass when the second part can’t finish', async () => {
      vi.mocked(findSharedCode).mockRejectedValue(new Error('Docker is down'));
      await worker.process(job, 'token');
      expect(saved()).toMatchObject({ passed: false });
      expect(run).toMatchObject({ status: GradingStatusEnum.ERROR });
    });

    it('skips the second part when the grader gets nothing of the student’s', async () => {
      run.lab.settings = settings;
      vi.mocked(prepareJobFiles).mockResolvedValue({
        jobDir: '/tmp/x',
        graderZip: '/g.zip',
        studentZip: '/s.zip',
        studentFile: null,
        hasTextAnswer: false,
      });
      await worker.process(job, 'token');
      expect(findSharedCode).not.toHaveBeenCalled();
      expect(saved()).toMatchObject({ passed: true });
    });
  });

  it('keeps only the newest runs of the sample', async () => {
    vi.mocked(runGrader).mockResolvedValue({ score: 1, feedbackHtml: '' });
    em.find.mockResolvedValue([{ id: 1 }, { id: 2 }]);

    await worker.process(job, 'token');

    expect(em.find).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ sample: 11 }),
      expect.objectContaining({ offset: 20 }),
    );
    expect(em.nativeDelete).toHaveBeenCalledWith(expect.anything(), {
      id: { $in: [1, 2] },
    });
  });
});
