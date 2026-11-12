import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  CONTAINER_GRADER_ZIP,
  CONTAINER_JOB_INPUT,
  CONTAINER_STUDENT_ZIP,
  CONTAINER_WORKSPACE,
  containerWorkspacePath,
  getJobDir,
  prepareScriptArgs,
  prepareWorkspace,
  type WorkspaceJob,
} from './prepareWorkspace';
import { exists, listTree, makeConfig } from '../test-utils/zipFixtures';

describe('workspace paths', () => {
  it('puts each job in its own temp folder', () => {
    expect(getJobDir(42)).toBe(path.join(os.tmpdir(), 'submission-42'));
  });

  it.each([
    ['student', '/workspace/student'],
    ['out/out.json', '/workspace/out/out.json'],
    ['.', '/workspace'],
    ['a/../b', '/workspace/b'],
  ])('maps %s to %s inside the container', (relative, expected) => {
    expect(containerWorkspacePath(relative)).toBe(expected);
  });

  it.each(['..', '../etc/passwd', 'a/../../b'])(
    'refuses %s, which leaves the workspace',
    (relative) => {
      expect(() => containerWorkspacePath(relative)).toThrow(
        `Config path "${relative}" is outside the workspace`,
      );
    },
  );

  it('does not treat a sibling folder that shares the prefix as inside', () => {
    expect(() => containerWorkspacePath('../workspace-evil')).toThrow();
  });
});

describe('prepareScriptArgs', () => {
  const files = {
    jobDir: '/host/job',
    graderZip: '/host/grader.zip',
    studentZip: '/host/work.zip',
    hasTextAnswer: false,
  };

  it('points the script at the container mounts, never at host paths', () => {
    const args = prepareScriptArgs(files, makeConfig(), 1024, 10, {
      uid: 1000,
      gid: 1000,
    });
    expect(args).toEqual({
      workspace: CONTAINER_WORKSPACE,
      maxUnzippedBytes: 1024,
      maxEntries: 10,
      owner: { uid: 1000, gid: 1000 },
      graderZip: CONTAINER_GRADER_ZIP,
      graderFrom: null,
      studentZip: CONTAINER_STUDENT_ZIP,
      graderDir: 'teachers',
      studentDir: 'student',
      unwrapSingleFolder: true,
      textAnswer: null,
      inputFrom: `${CONTAINER_JOB_INPUT}/input.json`,
      inputFilePath: 'teachers/assignment.json',
      resultFiles: ['out/out.json'],
    });
    expect(JSON.stringify(args)).not.toContain('/host');
  });

  it('includes the text answer and report when there are any', () => {
    const args = prepareScriptArgs(
      { ...files, studentZip: null, hasTextAnswer: true },
      makeConfig({ reportFilePath: 'out/report.txt' }),
      1024,
      10,
      null,
    );
    expect(args.studentZip).toBeNull();
    expect(args.textAnswer).toEqual({
      from: `${CONTAINER_JOB_INPUT}/answer.txt`,
      to: 'student/answer.txt',
    });
    expect(args.resultFiles).toEqual(['out/out.json', 'out/report.txt']);
  });
});

describe('prepareWorkspace', () => {
  let storageRoot: string;
  const submissionId = 987654;

  const makeJob = (overrides: Partial<WorkspaceJob> = {}): WorkspaceJob => ({
    jobDir: getJobDir(submissionId),
    graderZip: path.join(storageRoot, 'gradingfiles', 'grader.zip'),
    answer: {
      kind: 'zip',
      zipPath: path.join(storageRoot, 'submissions', 'work.zip'),
    },
    totalPoints: 10,
    config: makeConfig(),
    ...overrides,
  });

  // The input file the grader reads; only its paths are looked at closely
  interface GraderInput {
    paths: Record<string, string | null>;
  }
  const readInput = async (): Promise<GraderInput> =>
    JSON.parse(
      await fs.readFile(
        path.join(getJobDir(submissionId), 'input.json'),
        'utf8',
      ),
    ) as GraderInput;

  beforeEach(async () => {
    storageRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'prepare-storage-'));
    await fs.mkdir(path.join(storageRoot, 'gradingfiles'));
    await fs.mkdir(path.join(storageRoot, 'submissions'));
    await fs.writeFile(
      path.join(storageRoot, 'gradingfiles', 'grader.zip'),
      'g',
    );
    await fs.writeFile(path.join(storageRoot, 'submissions', 'work.zip'), 's');
  });

  afterEach(async () => {
    await fs.rm(storageRoot, { recursive: true, force: true });
    await fs.rm(getJobDir(submissionId), { recursive: true, force: true });
  });

  it('writes only the input file for a file submission, and finds both zips', async () => {
    const files = await prepareWorkspace(makeJob());

    expect(files).toEqual({
      jobDir: getJobDir(submissionId),
      graderZip: path.join(storageRoot, 'gradingfiles', 'grader.zip'),
      studentZip: path.join(storageRoot, 'submissions', 'work.zip'),
      hasTextAnswer: false,
    });
    // Nothing is unzipped on the host
    expect(await listTree(files.jobDir)).toEqual(['input.json']);
  });

  it('tells the grader where everything is inside the container', async () => {
    await prepareWorkspace(makeJob());
    expect(await readInput()).toEqual({
      points: 10,
      studentWorkPath: '../student',
      workspace: '/workspace',
      paths: {
        student: '/workspace/student',
        grader: '/workspace/teachers',
        input: '/workspace/teachers/assignment.json',
        output: '/workspace/out/out.json',
        report: null,
        textAnswer: null,
      },
    });
  });

  it.each(['<p>my answer</p>', '{"type":"doc","content":[]}'])(
    'writes a text answer (%s) next to the input file',
    async (text) => {
      const files = await prepareWorkspace(
        makeJob({ answer: { kind: 'text', text } }),
      );

      expect(files).toMatchObject({ studentZip: null, hasTextAnswer: true });
      expect(
        await fs.readFile(path.join(files.jobDir, 'answer.txt'), 'utf8'),
      ).toBe(text);
      expect((await readInput()).paths.textAnswer).toBe(
        '/workspace/student/answer.txt',
      );
    },
  );

  it('gives the student nothing when there is no answer', async () => {
    const files = await prepareWorkspace(makeJob({ answer: { kind: 'none' } }));
    expect(files).toMatchObject({ studentZip: null, hasTextAnswer: false });
  });

  it('includes the report path when the config has one', async () => {
    await prepareWorkspace(
      makeJob({ config: makeConfig({ reportFilePath: 'out/report.txt' }) }),
    );
    expect((await readInput()).paths.report).toBe('/workspace/out/report.txt');
  });

  it('starts from an empty job folder', async () => {
    const jobDir = getJobDir(submissionId);
    await fs.mkdir(jobDir, { recursive: true });
    await fs.writeFile(path.join(jobDir, 'leftover.txt'), 'old run');

    await prepareWorkspace(makeJob());

    expect(await exists(path.join(jobDir, 'leftover.txt'))).toBe(false);
  });

  it('rejects when the grading file is missing', async () => {
    await expect(
      prepareWorkspace(
        makeJob({ graderZip: path.join(storageRoot, 'missing.zip') }),
      ),
    ).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('rejects when the submission file is missing', async () => {
    await expect(
      prepareWorkspace(
        makeJob({
          answer: {
            kind: 'zip',
            zipPath: path.join(storageRoot, 'missing.zip'),
          },
        }),
      ),
    ).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('rejects a config path that leaves the workspace', async () => {
    await expect(
      prepareWorkspace(makeJob({ config: makeConfig({ studentDir: '../x' }) })),
    ).rejects.toThrow('Config path "../x" is outside the workspace');
  });
});
