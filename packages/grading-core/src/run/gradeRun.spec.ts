import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { gzipSync } from 'zlib';
import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  vi,
  type Mock,
} from 'vitest';
import { makeConfig } from '../test-utils/zipFixtures';
import { stub } from '../test-utils/stub';
import { ActivityStatusEnum } from './activityLog';
import { cleanupWorkspace } from './cleanupWorkspace';
import {
  type ContainerFile,
  type ContainerResult,
  GradingContainer,
} from './dockerRunner';
import { gradeRun, type GradeRunInput } from './gradeRun';
import { GradingError } from './gradingError';
import { GradingRunPhaseEnum } from './gradingRunPhase';
import { type JobFiles, prepareWorkspace } from './prepareWorkspace';

const start = vi.hoisted(() =>
  vi.fn<(...args: unknown[]) => Promise<GradingContainer>>(),
);
vi.mock('./dockerRunner', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  GradingContainer: { start },
}));
vi.mock('./prepareWorkspace', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  prepareWorkspace: vi.fn(),
}));
vi.mock('./cleanupWorkspace', () => ({ cleanupWorkspace: vi.fn() }));

const JOB_FILES: JobFiles = {
  jobDir: '/tmp/job',
  graderZip: '/data/grader.zip',
  studentZip: '/data/work.zip',
  hasTextAnswer: false,
};

interface FakeContainer {
  files: Map<string, ContainerFile>;
  prepare: Mock<() => Promise<void>>;
  run: Mock<() => Promise<ContainerResult>>;
  readFile: Mock<(relative: string) => Promise<ContainerFile | null>>;
  remove: Mock<() => Promise<void>>;
  snapshotWorkspace: Mock<() => Promise<{ truncated: boolean; entries: [] }>>;
  saveActivityLog: Mock<
    (
      destination: string,
    ) => Promise<{ status: ActivityStatusEnum; bytes: number }>
  >;
}

function result(overrides: Partial<ContainerResult> = {}): ContainerResult {
  return {
    exitCode: 0,
    timedOut: false,
    hostKilled: false,
    stdout: 'out',
    stderr: '',
    stdoutTruncated: false,
    stderrTruncated: false,
    ...overrides,
  };
}

function makeContainer(): FakeContainer {
  const files = new Map<string, ContainerFile>();
  return {
    files,
    prepare: vi.fn(() => Promise.resolve()),
    run: vi.fn(() => Promise.resolve(result())),
    readFile: vi.fn((relative: string) =>
      Promise.resolve(files.get(relative) ?? null),
    ),
    remove: vi.fn(() => Promise.resolve()),
    snapshotWorkspace: vi.fn(() =>
      Promise.resolve({ truncated: false, entries: [] as [] }),
    ),
    saveActivityLog: vi.fn(async (destination: string) => {
      const log = gzipSync(
        '101  12:00:00.000001 execve("/bin/ls", ["ls"], 0x0 /* 0 vars */) = 0 <0.0001>\n',
      );
      await fs.writeFile(destination, log);
      return { status: ActivityStatusEnum.RECORDED, bytes: log.length };
    }),
  };
}

function writes(container: FakeContainer, files: Record<string, string>) {
  for (const [name, content] of Object.entries(files)) {
    container.files.set(name, {
      content: Buffer.from(content),
      truncated: false,
    });
  }
}

describe('gradeRun', () => {
  let container: FakeContainer;
  let root: string;
  let input: GradeRunInput;

  beforeEach(async () => {
    vi.clearAllMocks();
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'grade-run-spec-'));
    container = makeContainer();
    start.mockResolvedValue(stub<GradingContainer>(container));
    vi.mocked(prepareWorkspace).mockResolvedValue(JOB_FILES);
    vi.mocked(cleanupWorkspace).mockResolvedValue(undefined);
    input = {
      config: makeConfig(),
      graderZip: '/data/grader.zip',
      answer: { kind: 'zip', zipPath: '/data/work.zip' },
      totalPoints: 10,
      jobDir: '/tmp/job',
    };
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it('grades a submission and returns the score and feedback', async () => {
    writes(container, {
      'out/out.json': JSON.stringify({
        score: 12,
        feedbackHtml: '<p>Nice</p><script>x()</script>',
      }),
    });
    const phases: GradingRunPhaseEnum[] = [];
    const runImage = { tag: 'stepladder-grader:1', graderBaked: true };

    const graded = await gradeRun(
      { ...input, runImage },
      { onPhase: (phase) => phases.push(phase) },
    );

    expect(graded).toMatchObject({
      ok: true,
      // Capping at the step's points is the caller's call
      score: 12,
      rawFeedbackHtml: '<p>Nice</p><script>x()</script>',
      feedbackHtml: '<p>Nice</p>',
      outcome: { phase: null, exitCode: 0, stdout: 'out', reportedScore: 12 },
    });
    expect(phases).toEqual([
      GradingRunPhaseEnum.PREPARE,
      GradingRunPhaseEnum.RUN,
      GradingRunPhaseEnum.READ_OUTPUT,
    ]);
    expect(prepareWorkspace).toHaveBeenCalledWith({
      jobDir: '/tmp/job',
      graderZip: '/data/grader.zip',
      answer: { kind: 'zip', zipPath: '/data/work.zip' },
      totalPoints: 10,
      config: input.config,
    });
    expect(start).toHaveBeenCalledWith(JOB_FILES, input.config, runImage);
    expect(container.remove).toHaveBeenCalledTimes(1);
    expect(cleanupWorkspace).toHaveBeenCalledWith('/tmp/job');
  });

  it('returns a failure the student can read, and still cleans up', async () => {
    container.run.mockResolvedValue(result({ exitCode: 2, stderr: 'boom' }));

    const graded = await gradeRun(input);

    expect(graded).toMatchObject({
      ok: false,
      reason: 'Grader exited with code 2',
      detail: 'Grader exited with code 2',
      outcome: { phase: GradingRunPhaseEnum.RUN, exitCode: 2, stderr: 'boom' },
    });
    expect(graded.ok || graded.error).toBeInstanceOf(GradingError);
    expect(container.remove).toHaveBeenCalledTimes(1);
    expect(cleanupWorkspace).toHaveBeenCalledWith('/tmp/job');
  });

  it('fails in the PREPARE phase when the files are missing', async () => {
    vi.mocked(prepareWorkspace).mockRejectedValue(
      new Error('ENOENT: grader.zip'),
    );

    const graded = await gradeRun(input);

    expect(graded).toMatchObject({
      ok: false,
      reason:
        'Could not prepare the grading workspace (the submission or grading file is missing or unreadable)',
      outcome: { phase: GradingRunPhaseEnum.PREPARE },
    });
    expect(graded.ok ? '' : graded.detail).toContain(
      'Caused by: ENOENT: grader.zip',
    );
    expect(start).not.toHaveBeenCalled();
    expect(cleanupWorkspace).toHaveBeenCalledWith('/tmp/job');
  });

  it('hides the message of an unexpected error but keeps it for staff', async () => {
    container.prepare.mockRejectedValue(new Error('socket hang up'));

    const graded = await gradeRun(input);

    expect(graded).toMatchObject({
      ok: false,
      reason: 'An unexpected error occurred while grading',
    });
    expect(graded.ok ? '' : graded.detail).toContain('socket hang up');
  });

  it('saves the activity log where the caller asked', async () => {
    writes(container, {
      'out/out.json': JSON.stringify({ score: 1, feedbackHtml: '' }),
    });
    const activityLogPath = path.join(root, 'logs', 'run-5.log.gz');

    const graded = await gradeRun({
      ...input,
      config: makeConfig({ recordActivity: true }),
      activityLogPath,
    });

    expect(graded.outcome.activity).toMatchObject({
      status: ActivityStatusEnum.RECORDED,
      fileName: 'run-5.log.gz',
    });
    expect(graded.outcome.activity?.summary?.programs).toEqual([
      expect.objectContaining({ detail: '/bin/ls' }),
    ]);
    await expect(fs.access(activityLogPath)).resolves.toBeUndefined();
  });

  it('records the activity log as failed when there is nowhere to keep it', async () => {
    writes(container, {
      'out/out.json': JSON.stringify({ score: 1, feedbackHtml: '' }),
    });

    const graded = await gradeRun({
      ...input,
      config: makeConfig({ recordActivity: true }),
    });

    expect(graded.ok).toBe(true);
    expect(graded.outcome.activity).toEqual({
      status: ActivityStatusEnum.FAILED,
    });
    expect(container.saveActivityLog).not.toHaveBeenCalled();
  });
});
