import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { getJobTempDir } from '../common/functions/storagePaths';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import {
  CONTAINER_GRADER_ZIP,
  CONTAINER_JOB_INPUT,
  CONTAINER_STUDENT_ZIP,
  CONTAINER_WORKSPACE,
  containerWorkspacePath,
  getJobDir,
  prepareJobFiles,
  prepareScriptArgs,
  prepareWorkspace,
  studentPrepareScriptArgs,
  type WorkspaceJob,
} from './prepareWorkspace';
import { exists, listTree, makeConfig } from '../test-utils/zipFixtures';

describe('workspace paths', () => {
  it('puts each job in its own folder under storage, isolated by runId when provided', () => {
    expect(getJobDir(42)).toBe(path.join(getJobTempDir(), 'submission-42'));
    expect(getJobDir(42, 9)).toBe(
      path.join(getJobTempDir(), 'submission-42-run-9'),
    );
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
    studentFile: null,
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
      studentFile: null,
      graderDir: 'teachers',
      studentDir: 'student',
      unwrapSingleFolder: true,
      textAnswer: null,
      inputFrom: `${CONTAINER_JOB_INPUT}/input.json`,
      inputFilePath: 'teachers/assignment.json',
      resultFiles: ['out/out.json'],
      studentReadOnly: false,
      preparedMark: null,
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

describe('studentPrepareScriptArgs', () => {
  it('lays out the submission and nothing of the grader’s', () => {
    const args = studentPrepareScriptArgs(
      {
        jobDir: '/host/job',
        graderZip: '/host/grader.zip',
        studentZip: null,
        studentFile: null,
        hasTextAnswer: true,
      },
      makeConfig({ reportFilePath: 'out/report.txt' }),
      1024,
      10,
      null,
    );
    expect(args).toMatchObject({
      graderZip: null,
      graderFrom: null,
      graderDir: null,
      inputFrom: null,
      inputFilePath: null,
      resultFiles: [],
      studentDir: 'student',
      textAnswer: {
        from: '/grading-files/answer.txt',
        to: 'student/answer.txt',
      },
    });
    // The job folder also holds the grader's input, so it isn't mounted
    expect(JSON.stringify(args)).not.toContain(CONTAINER_JOB_INPUT);
  });
});

describe('prepareWorkspace', () => {
  let storageRoot: string;
  const originalStorageDir = process.env.STORAGE_DIR;
  const submissionId = 987654;

  const makeJob = (overrides: Partial<WorkspaceJob> = {}): WorkspaceJob => ({
    submissionId,
    type: SubmissionTypeEnum.FileUpload,
    content: 'work.zip',
    graderFileName: 'grader.zip',
    totalPoints: 10,
    config: makeConfig(),
    ...overrides,
  });

  const readInput = async () =>
    JSON.parse(
      await fs.readFile(
        path.join(getJobDir(submissionId), 'input.json'),
        'utf8',
      ),
    );

  beforeEach(async () => {
    storageRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'prepare-storage-'));
    process.env.STORAGE_DIR = storageRoot;
    await fs.mkdir(path.join(storageRoot, 'gradingfiles'));
    await fs.mkdir(path.join(storageRoot, 'submissions'));
    await fs.writeFile(
      path.join(storageRoot, 'gradingfiles', 'grader.zip'),
      'g',
    );
    await fs.writeFile(path.join(storageRoot, 'submissions', 'work.zip'), 's');
  });

  afterEach(async () => {
    if (originalStorageDir === undefined) {
      delete process.env.STORAGE_DIR;
    } else {
      process.env.STORAGE_DIR = originalStorageDir;
    }
    await fs.rm(storageRoot, { recursive: true, force: true });
    await fs.rm(getJobDir(submissionId), { recursive: true, force: true });
  });

  it('writes only the input file for a file submission, and finds both zips', async () => {
    const files = await prepareWorkspace(makeJob());

    expect(files).toEqual({
      jobDir: getJobDir(submissionId),
      graderZip: path.join(storageRoot, 'gradingfiles', 'grader.zip'),
      studentZip: path.join(storageRoot, 'submissions', 'work.zip'),
      studentFile: null,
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
        studentFile: null,
        textAnswer: null,
      },
    });
  });

  it('hands a File submission over unzipped, under the name the student gave it', async () => {
    const stored = '3_7_1234__my diagram.png';
    await fs.writeFile(path.join(storageRoot, 'submissions', stored), 'png');

    const files = await prepareWorkspace(
      makeJob({ type: SubmissionTypeEnum.File, content: stored }),
    );

    expect(files).toMatchObject({
      studentZip: null,
      studentFile: {
        hostPath: path.join(storageRoot, 'submissions', stored),
        name: 'my diagram.png',
      },
      hasTextAnswer: false,
    });
    expect((await readInput()).paths.studentFile).toBe(
      '/workspace/student/my diagram.png',
    );
  });

  it.each([SubmissionTypeEnum.PlainText, SubmissionTypeEnum.RichText])(
    'writes a %s answer next to the input file',
    async (type) => {
      const files = await prepareWorkspace(
        makeJob({ type, content: '<p>my answer</p>' }),
      );

      expect(files).toMatchObject({ studentZip: null, hasTextAnswer: true });
      expect(
        await fs.readFile(path.join(files.jobDir, 'answer.txt'), 'utf8'),
      ).toBe('<p>my answer</p>');
      expect((await readInput()).paths.textAnswer).toBe(
        '/workspace/student/answer.txt',
      );
    },
  );

  it('gives the student nothing when the type is None', async () => {
    const files = await prepareWorkspace(
      makeJob({ type: SubmissionTypeEnum.None, content: '' }),
    );
    expect(files).toMatchObject({ studentZip: null, hasTextAnswer: false });
  });

  it('includes the report path when the config has one', async () => {
    await prepareWorkspace(
      makeJob({ config: makeConfig({ reportFilePath: 'out/report.txt' }) }),
    );
    expect((await readInput()).paths.report).toBe('/workspace/out/report.txt');
  });

  it('only uses the base name of stored file names', async () => {
    const files = await prepareWorkspace(
      makeJob({
        content: '../../somewhere/work.zip',
        graderFileName: 'nested/dir/grader.zip',
      }),
    );
    expect(files.graderZip).toBe(
      path.join(storageRoot, 'gradingfiles', 'grader.zip'),
    );
    expect(files.studentZip).toBe(
      path.join(storageRoot, 'submissions', 'work.zip'),
    );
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
      prepareWorkspace(makeJob({ graderFileName: 'missing.zip' })),
    ).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('rejects when the submission file is missing', async () => {
    await expect(
      prepareWorkspace(makeJob({ content: 'missing.zip' })),
    ).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('rejects a config path that leaves the workspace', async () => {
    await expect(
      prepareWorkspace(makeJob({ config: makeConfig({ studentDir: '../x' }) })),
    ).rejects.toThrow('Config path "../x" is outside the workspace');
  });
});

describe('prepareJobFiles', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'job-files-'));
    await fs.writeFile(path.join(dir, 'grader.zip'), 'g');
    await fs.writeFile(path.join(dir, 'sample.zip'), 's');
  });

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('takes a zip answer straight from its host path', async () => {
    const files = await prepareJobFiles({
      jobDir: path.join(dir, 'job'),
      graderZip: path.join(dir, 'grader.zip'),
      answer: { kind: 'zip', hostPath: path.join(dir, 'sample.zip') },
      totalPoints: 5,
      config: makeConfig(),
    });
    expect(files.studentZip).toBe(path.join(dir, 'sample.zip'));
    expect(files.hasTextAnswer).toBe(false);
  });

  it('writes a text answer into the job folder', async () => {
    const files = await prepareJobFiles({
      jobDir: path.join(dir, 'job'),
      graderZip: path.join(dir, 'grader.zip'),
      answer: { kind: 'text', content: 'hello' },
      totalPoints: 5,
      config: makeConfig(),
    });
    expect(files.hasTextAnswer).toBe(true);
    expect(await listTree(files.jobDir)).toEqual(['answer.txt', 'input.json']);
  });

  it.each([
    [false, '/workspace/student/my work.txt'],
    [true, null],
  ])(
    'points the grader at an uploaded file it can open (isolated: %s)',
    async (isolated, studentFile) => {
      const files = await prepareJobFiles({
        jobDir: path.join(dir, 'job'),
        graderZip: path.join(dir, 'grader.zip'),
        answer: {
          kind: 'file',
          hostPath: path.join(dir, 'sample.zip'),
          name: 'my work.txt',
        },
        totalPoints: 5,
        config: makeConfig(),
        isolated,
      });
      const input: unknown = JSON.parse(
        await fs.readFile(path.join(files.jobDir, 'input.json'), 'utf8'),
      );
      expect(input).toMatchObject({ paths: { studentFile } });
      // The student container still needs it
      expect(files.studentFile?.name).toBe('my work.txt');
    },
  );

  it('gives the grader no answer for kind none', async () => {
    const files = await prepareJobFiles({
      jobDir: path.join(dir, 'job'),
      graderZip: path.join(dir, 'grader.zip'),
      answer: { kind: 'none' },
      totalPoints: 5,
      config: makeConfig(),
    });
    expect(files).toMatchObject({
      studentZip: null,
      studentFile: null,
      hasTextAnswer: false,
    });
  });
});
