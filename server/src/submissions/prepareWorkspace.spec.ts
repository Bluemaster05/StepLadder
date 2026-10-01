import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { crc32 } from 'zlib';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { ResolvedGraderConfig } from '../grader-configs/graderConfigStore';
import { NetworkAccessEnum } from '../grader-configs/enums/networkAccess.enum';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import {
  CONTAINER_WORKSPACE,
  containerWorkspacePath,
  getJobDir,
  hostWorkspacePath,
  prepareWorkspace,
  type WorkspaceJob,
} from './prepareWorkspace';

const TESTING_ZIPS = path.resolve(__dirname, '../../test/testingZips');

interface ZipEntry {
  name: string;
  data?: string;
}

/** Build an uncompressed ("stored") zip, enough for unzipper to read. */
function buildZip(entries: ZipEntry[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const data = Buffer.from(entry.data ?? '', 'utf8');
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0, 6); // flags
    local.writeUInt16LE(0, 8); // stored
    local.writeUInt32LE(0, 10); // time + date
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt32LE(0, 12);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(entry.name.endsWith('/') ? 0x10 : 0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);

    offset += local.length + name.length + data.length;
  }
  const centralDir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralDir, end]);
}

function makeConfig(
  overrides: Partial<ResolvedGraderConfig> = {},
): ResolvedGraderConfig {
  return {
    configId: null,
    name: 'App default',
    isSystemDefault: true,
    image: 'node:20-bullseye',
    networkAccess: NetworkAccessEnum.NONE,
    timeoutSeconds: 200,
    memoryMb: 512,
    requestedTimeoutSeconds: 200,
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

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function listTree(dir: string, prefix = ''): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      out.push(`${rel}/`, ...(await listTree(path.join(dir, entry.name), rel)));
    } else {
      out.push(rel);
    }
  }
  return out.sort();
}

describe('workspace paths', () => {
  describe('getJobDir', () => {
    it('is a per-submission folder in the OS temp dir', () => {
      expect(getJobDir(42)).toBe(path.join(os.tmpdir(), 'submission-42'));
      expect(getJobDir(1)).not.toBe(getJobDir(2));
    });
  });

  describe('hostWorkspacePath', () => {
    const jobDir = path.join(os.tmpdir(), 'submission-1');

    it.each([
      ['student', path.join(jobDir, 'student')],
      ['out/out.json', path.join(jobDir, 'out', 'out.json')],
      ['./teachers/../student', path.join(jobDir, 'student')],
      ['.', jobDir],
      ['', jobDir],
    ])('resolves %j inside the job folder', (relative, expected) => {
      expect(hostWorkspacePath(jobDir, relative)).toBe(expected);
    });

    it.each([
      '..',
      '../other',
      'student/../../escape',
      '../submission-1-sibling/file',
      path.resolve(os.tmpdir(), 'elsewhere'),
    ])('rejects %j because it leaves the job folder', (relative) => {
      expect(() => hostWorkspacePath(jobDir, relative)).toThrow(
        `Config path "${relative}" is outside the workspace`,
      );
    });

    it('accepts a job folder given with a trailing separator', () => {
      expect(hostWorkspacePath(jobDir + path.sep, 'student')).toBe(
        path.join(jobDir, 'student'),
      );
    });
  });

  describe('containerWorkspacePath', () => {
    it.each([
      ['student', '/workspace/student'],
      ['.', '/workspace'],
      ['teachers/assignment.json', '/workspace/teachers/assignment.json'],
      ['a/../b', '/workspace/b'],
    ])('maps %j to %j', (relative, expected) => {
      expect(containerWorkspacePath(relative)).toBe(expected);
    });

    it('is rooted at CONTAINER_WORKSPACE', () => {
      expect(CONTAINER_WORKSPACE).toBe('/workspace');
    });
  });
});

describe('prepareWorkspace', () => {
  let storageRoot: string;
  let submissionId: number;
  const jobDirs: string[] = [];

  async function addGradingFile(name: string, contents: Buffer) {
    const dir = path.join(storageRoot, 'gradingfiles');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, name), contents);
  }

  async function addSubmissionFile(name: string, contents: Buffer) {
    const dir = path.join(storageRoot, 'submissions');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, name), contents);
  }

  function makeJob(overrides: Partial<WorkspaceJob> = {}): WorkspaceJob {
    return {
      submissionId,
      type: SubmissionTypeEnum.FileUpload,
      content: 'submission.zip',
      graderFileName: 'basic-grader.zip',
      totalPoints: 10,
      config: makeConfig(),
      ...overrides,
    };
  }

  async function run(job: WorkspaceJob): Promise<string> {
    jobDirs.push(getJobDir(job.submissionId));
    return prepareWorkspace(job);
  }

  async function readInput(jobDir: string, rel = 'teachers/assignment.json') {
    const raw = await fs.readFile(path.join(jobDir, rel), 'utf8');
    const parsed: unknown = JSON.parse(raw);
    return parsed;
  }

  beforeEach(async () => {
    storageRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'prep-spec-'));
    vi.stubEnv('STORAGE_DIR', storageRoot);
    // Unlikely to collide with a real submission's folder
    submissionId = 900_000_000 + Math.floor(Math.random() * 99_000_000);

    await addGradingFile(
      'basic-grader.zip',
      await fs.readFile(path.join(TESTING_ZIPS, 'basic-grader.zip')),
    );
    await addSubmissionFile(
      'submission.zip',
      await fs.readFile(path.join(TESTING_ZIPS, 'submission.zip')),
    );
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    for (const dir of jobDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
    await fs.rm(storageRoot, { recursive: true, force: true });
  });

  it('lays out a file submission with the default config', async () => {
    const jobDir = await run(makeJob());

    expect(jobDir).toBe(getJobDir(submissionId));
    expect(await listTree(jobDir)).toEqual([
      'out/',
      'student/',
      'student/index.js',
      'teachers/',
      'teachers/assignment.json',
      'teachers/run.sh',
      'teachers/tests.js',
    ]);
    expect(await readInput(jobDir)).toEqual({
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

  it('keeps the zip folders when unwrapSingleFolder is off', async () => {
    const jobDir = await run(
      makeJob({ config: makeConfig({ unwrapSingleFolder: false }) }),
    );
    const tree = await listTree(jobDir);
    expect(tree).toContain('teachers/basic-grader/run.sh');
    expect(tree).toContain('student/submission/index.js');
    expect(tree).not.toContain('student/index.js');
  });

  it('unwraps nested single folders repeatedly', async () => {
    await addSubmissionFile(
      'nested.zip',
      buildZip([
        { name: 'outer/' },
        { name: 'outer/inner/' },
        { name: 'outer/inner/main.js', data: 'console.log(1)' },
        { name: 'outer/inner/lib/util.js', data: 'x' },
      ]),
    );
    const jobDir = await run(makeJob({ content: 'nested.zip' }));
    const tree = await listTree(path.join(jobDir, 'student'));
    expect(tree).toEqual(['lib/', 'lib/util.js', 'main.js']);
  });

  it('does not unwrap a zip with several top-level entries', async () => {
    await addSubmissionFile(
      'flat.zip',
      buildZip([
        { name: 'src/' },
        { name: 'src/a.js', data: 'a' },
        { name: 'README.md', data: 'readme' },
      ]),
    );
    const jobDir = await run(makeJob({ content: 'flat.zip' }));
    expect(await listTree(path.join(jobDir, 'student'))).toEqual([
      'README.md',
      'src/',
      'src/a.js',
    ]);
  });

  it('does not unwrap a zip whose only entry is a file', async () => {
    await addSubmissionFile(
      'single-file.zip',
      buildZip([{ name: 'answer.py', data: 'print(1)' }]),
    );
    const jobDir = await run(makeJob({ content: 'single-file.zip' }));
    expect(await listTree(path.join(jobDir, 'student'))).toEqual(['answer.py']);
  });

  // A child with the folder's own name used to be renamed onto the folder being emptied
  it('unwraps a single folder that contains a same-named folder', async () => {
    await addSubmissionFile(
      'same-name.zip',
      buildZip([
        { name: 'app/' },
        { name: 'app/app/' },
        { name: 'app/app/main.js', data: 'x' },
      ]),
    );
    const jobDir = await run(makeJob({ content: 'same-name.zip' }));
    // Still a single folder after one pass, so it is unwrapped again
    expect(await listTree(path.join(jobDir, 'student'))).toEqual(['main.js']);
    expect(
      await fs.readFile(path.join(jobDir, 'student', 'main.js'), 'utf8'),
    ).toBe('x');
  });

  it('keeps a same-named folder that has siblings', async () => {
    await addSubmissionFile(
      'same-name-siblings.zip',
      buildZip([
        { name: 'app/' },
        { name: 'app/app/' },
        { name: 'app/app/main.js', data: 'x' },
        { name: 'app/README.md', data: 'readme' },
      ]),
    );
    const jobDir = await run(makeJob({ content: 'same-name-siblings.zip' }));
    expect(await listTree(path.join(jobDir, 'student'))).toEqual([
      'README.md',
      'app/',
      'app/main.js',
    ]);
  });

  it('unwraps a single folder that contains a same-named file', async () => {
    await addSubmissionFile(
      'same-name-file.zip',
      buildZip([{ name: 'app/' }, { name: 'app/app', data: 'binary' }]),
    );
    const jobDir = await run(makeJob({ content: 'same-name-file.zip' }));
    expect(await listTree(path.join(jobDir, 'student'))).toEqual(['app']);
  });

  it.each([SubmissionTypeEnum.PlainText, SubmissionTypeEnum.RichText])(
    'writes a %s answer to the text answer file',
    async (type) => {
      const jobDir = await run(
        makeJob({ type, content: '<p>my answer</p>\nline 2' }),
      );
      expect(
        await fs.readFile(path.join(jobDir, 'student', 'answer.txt'), 'utf8'),
      ).toBe('<p>my answer</p>\nline 2');
      expect(await listTree(path.join(jobDir, 'student'))).toEqual([
        'answer.txt',
      ]);
      const input = await readInput(jobDir);
      expect(input).toMatchObject({
        paths: { textAnswer: '/workspace/student/answer.txt' },
      });
    },
  );

  it('writes nothing for the student when the type is None', async () => {
    const jobDir = await run(
      makeJob({ type: SubmissionTypeEnum.None, content: '' }),
    );
    expect(await listTree(path.join(jobDir, 'student'))).toEqual([]);
    expect(await readInput(jobDir)).toMatchObject({
      paths: { textAnswer: null },
    });
  });

  it('only uses the base name of stored file names', async () => {
    const jobDir = await run(
      makeJob({
        content: '../../somewhere/submission.zip',
        graderFileName: 'nested/dir/basic-grader.zip',
      }),
    );
    expect(await exists(path.join(jobDir, 'student', 'index.js'))).toBe(true);
    expect(await exists(path.join(jobDir, 'teachers', 'run.sh'))).toBe(true);
  });

  it('honours custom config paths', async () => {
    const config = makeConfig({
      studentDir: 'work/student',
      graderDir: 'grader',
      inputFilePath: 'io/input/job.json',
      outputFilePath: 'io/output/result.json',
      reportFilePath: 'io/report.md',
      textAnswerFileName: 'response.md',
    });
    const jobDir = await run(
      makeJob({
        type: SubmissionTypeEnum.PlainText,
        content: 'hello',
        totalPoints: 25,
        config,
      }),
    );

    expect(await listTree(jobDir)).toEqual([
      'grader/',
      'grader/run.sh',
      'grader/tests.js',
      'io/',
      'io/input/',
      'io/input/job.json',
      'io/output/',
      'work/',
      'work/student/',
      'work/student/response.md',
    ]);
    expect(await readInput(jobDir, 'io/input/job.json')).toEqual({
      points: 25,
      studentWorkPath: '../../work/student',
      workspace: '/workspace',
      paths: {
        student: '/workspace/work/student',
        grader: '/workspace/grader',
        input: '/workspace/io/input/job.json',
        output: '/workspace/io/output/result.json',
        report: '/workspace/io/report.md',
        textAnswer: '/workspace/work/student/response.md',
      },
    });
  });

  it('removes output and report files the zips tried to supply', async () => {
    await addGradingFile(
      'cheaty-grader.zip',
      buildZip([
        { name: 'run.sh', data: 'echo' },
        { name: 'out/' },
        { name: 'out/out.json', data: '{"score":100,"feedbackHtml":""}' },
        { name: 'report.txt', data: 'fake report' },
      ]),
    );
    const config = makeConfig({
      graderDir: '.',
      inputFilePath: 'assignment.json',
      reportFilePath: 'report.txt',
    });
    const jobDir = await run(
      makeJob({ graderFileName: 'cheaty-grader.zip', config }),
    );

    expect(await exists(path.join(jobDir, 'run.sh'))).toBe(true);
    expect(await exists(path.join(jobDir, 'out', 'out.json'))).toBe(false);
    expect(await exists(path.join(jobDir, 'report.txt'))).toBe(false);
    // The folder for the output is still there for the grader to write into
    expect(await exists(path.join(jobDir, 'out'))).toBe(true);
  });

  it('removes a result path the student zip turned into a folder', async () => {
    await addSubmissionFile(
      'dir-output.zip',
      buildZip([
        { name: 'index.js', data: 'x' },
        { name: 'result.json/' },
        { name: 'result.json/inner.txt', data: 'y' },
      ]),
    );
    const config = makeConfig({
      unwrapSingleFolder: false,
      outputFilePath: 'student/result.json',
    });
    const jobDir = await run(makeJob({ content: 'dir-output.zip', config }));
    expect(await exists(path.join(jobDir, 'student', 'result.json'))).toBe(
      false,
    );
    expect(await exists(path.join(jobDir, 'student', 'index.js'))).toBe(true);
  });

  it('skips zip entries that would escape the destination (zip slip)', async () => {
    const escapeName = `zip-slip-${submissionId}.txt`;
    await addSubmissionFile(
      'slip.zip',
      buildZip([
        { name: `../../${escapeName}`, data: 'pwned' },
        { name: 'ok.js', data: 'fine' },
      ]),
    );
    const jobDir = await run(
      makeJob({
        content: 'slip.zip',
        config: makeConfig({ unwrapSingleFolder: false }),
      }),
    );
    expect(await exists(path.join(jobDir, 'student', 'ok.js'))).toBe(true);
    expect(await exists(path.join(jobDir, escapeName))).toBe(false);
    expect(await exists(path.join(path.dirname(jobDir), escapeName))).toBe(
      false,
    );
  });

  it('rejects when the grading file is missing', async () => {
    await expect(
      run(makeJob({ graderFileName: 'does-not-exist.zip' })),
    ).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('rejects when the submission file is missing', async () => {
    await expect(
      run(makeJob({ content: 'does-not-exist.zip' })),
    ).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('rejects a corrupt zip', async () => {
    await addSubmissionFile(
      'corrupt.zip',
      Buffer.from('this is definitely not a zip file, just text'),
    );
    await expect(run(makeJob({ content: 'corrupt.zip' }))).rejects.toThrow();
  });

  it.each([
    ['studentDir', { studentDir: '../outside' }],
    ['graderDir', { graderDir: '../../outside' }],
  ])(
    'refuses a %s outside the workspace before writing anything',
    async (_label, overrides) => {
      await expect(
        run(makeJob({ config: makeConfig(overrides) })),
      ).rejects.toThrow('is outside the workspace');
      expect(await exists(getJobDir(submissionId))).toBe(false);
    },
  );

  it.each([
    ['inputFilePath', { inputFilePath: '../input.json' }],
    ['outputFilePath', { outputFilePath: '../out.json' }],
    ['reportFilePath', { reportFilePath: '../report.txt' }],
  ])('refuses an %s outside the workspace', async (_label, overrides) => {
    await expect(
      run(makeJob({ config: makeConfig(overrides) })),
    ).rejects.toThrow('is outside the workspace');
  });
});
