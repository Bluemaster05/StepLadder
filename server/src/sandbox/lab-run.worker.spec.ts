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
      settings,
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
  };
  let imageBuilder: {
    isImagePending: ReturnType<typeof vi.fn>;
    imageForRun: ReturnType<typeof vi.fn>;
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
    };
    imageBuilder = {
      isImagePending: vi.fn(() => Promise.resolve(false)),
      imageForRun: vi.fn(() =>
        Promise.resolve({ tag: 'img', graderBaked: false, build: null }),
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
