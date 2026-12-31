import { unzipSync, strFromU8 } from 'fflate';
import type { LabRunDetailDto } from '../labs/dto/lab.dto';
import { GradingStatusEnum } from '../submissions/enums/gradingStatus.enum';
import { ActivityStatusEnum } from '../submissions/activityLog';
import type { GraderConfigSnapshotDto } from '../grading-runs/dto/grading-run.dto';
import { NetworkAccessEnum } from '../grader-configs/enums/networkAccess.enum';
import {
  cleanZipPath,
  htmlToText,
  MAX_PUSHED_BYTES,
  pageOf,
  summarizeRun,
  tail,
  zipGraderFiles,
  type CurrentLabSettings,
} from './agentResults';

describe('htmlToText', () => {
  it('keeps the words and line breaks, drops markup and scripts', () => {
    expect(
      htmlToText(
        '<h2>Tests</h2><ul><li>add &amp; sub</li><li>div</li></ul><p>2 of 3<br>passed</p><script>x()</script>',
      ),
    ).toBe('Tests\n- add & sub\n- div\n2 of 3\npassed');
  });
});

describe('tail', () => {
  it('keeps the end and says what was cut', () => {
    expect(tail('abcdef', 10)).toBe('abcdef');
    expect(tail('abcdef', 2)).toMatch(/4 earlier characters[\s\S]*\nef$/);
    expect(tail(null, 2)).toBeNull();
  });
});

describe('pageOf', () => {
  it('pages through text', () => {
    expect(pageOf('abcdefg', 0, 3)).toMatchObject({
      text: 'abc',
      nextOffset: 3,
      totalLength: 7,
    });
    expect(pageOf('abcdefg', 6, 3)).toMatchObject({
      text: 'g',
      nextOffset: null,
    });
    expect(pageOf(null, 0, 3)).toMatchObject({ text: '', totalLength: 0 });
    expect(pageOf('abc', 99, 3)).toMatchObject({ text: '', offset: 3 });
  });
});

const SNAPSHOT: GraderConfigSnapshotDto = {
  configId: null,
  name: 'Playground: Lab',
  isSystemDefault: false,
  image: 'python:3.12-slim',
  networkAccess: NetworkAccessEnum.NONE,
  timeoutSeconds: 60,
  memoryMb: 512,
  requestedTimeoutSeconds: 60,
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
  setupCommand: null,
};
const current = (
  over: Partial<CurrentLabSettings> = {},
): CurrentLabSettings => ({
  graderFileName: 'lab-3_1.zip',
  config: SNAPSHOT,
  ...over,
});
const NOTHING: CurrentLabSettings = { graderFileName: null, config: null };

describe('summarizeRun', () => {
  const run = (over: Partial<LabRunDetailDto>): LabRunDetailDto => ({
    id: 1,
    sampleId: 2,
    status: GradingStatusEnum.GRADED,
    phase: null,
    queuedAt: '',
    queuePosition: null,
    startedAt: null,
    finishedAt: null,
    durationMs: 10,
    score: 5,
    exitCode: 0,
    timedOut: false,
    errorReason: null,
    agentName: null,
    isolated: false,
    isCheck: false,
    labId: 3,
    sampleName: 'Right',
    feedbackHtml: '<p>Good</p>',
    rawOutput: null,
    errorDetail: null,
    stdout: 'out',
    stdoutTruncated: false,
    stderr: '',
    stderrTruncated: false,
    report: null,
    reportTruncated: false,
    activityStatus: ActivityStatusEnum.NOT_REQUESTED,
    activitySummary: null,
    imageTag: null,
    imageBuildId: null,
    configSnapshot: SNAPSHOT,
    graderFileName: 'lab-3_1.zip',
    checkpoints: [],
    ...over,
  });

  it('compares the score with the expected one', () => {
    expect(summarizeRun(run({}), 5, 10, current())).toMatchObject({
      matchesExpected: true,
      feedback: 'Good',
      usedCurrentSettings: true,
    });
    expect(
      summarizeRun(run({}), 10, 10, current({ graderFileName: 'lab-3_2.zip' })),
    ).toMatchObject({
      matchesExpected: false,
      usedCurrentSettings: false,
    });
    expect(summarizeRun(run({}), null, 10, NOTHING).matchesExpected).toBeNull();
  });

  it('says a run is out of date when the settings changed, not only the zip', () => {
    const changed = current({
      config: { ...SNAPSHOT, command: 'bash teachers/other.sh' },
    });
    expect(summarizeRun(run({}), 5, 10, changed).usedCurrentSettings).toBe(
      false,
    );
    // A renamed lab still grades the same way
    const renamed = current({ config: { ...SNAPSHOT, name: 'Renamed' } });
    expect(summarizeRun(run({}), 5, 10, renamed).usedCurrentSettings).toBe(
      true,
    );
  });

  it('counts a failed run as not as expected, and a running one as unknown', () => {
    expect(
      summarizeRun(
        run({ status: GradingStatusEnum.ERROR, score: null }),
        5,
        10,
        NOTHING,
      ).matchesExpected,
    ).toBe(false);
    expect(
      summarizeRun(
        run({ status: GradingStatusEnum.RUNNING, score: null }),
        5,
        10,
        NOTHING,
      ).matchesExpected,
    ).toBeNull();
  });
});

describe('cleanZipPath', () => {
  it('normalises relative paths and refuses ones that escape', () => {
    expect(cleanZipPath('tests\\test_a.py')).toBe('tests/test_a.py');
    expect(cleanZipPath('./run.sh')).toBe('run.sh');
    expect(cleanZipPath('../x')).toEqual({
      error: expect.any(String) as string,
    });
    expect(cleanZipPath('a/../../x')).toEqual({
      error: expect.any(String) as string,
    });
    expect(cleanZipPath('/etc/passwd')).toEqual({
      error: expect.any(String) as string,
    });
    expect(cleanZipPath('C:/x')).toEqual({
      error: expect.any(String) as string,
    });
  });
});

describe('zipGraderFiles', () => {
  it('zips text and base64 files at their paths', () => {
    const zipped = zipGraderFiles([
      { path: 'run.sh', content: 'echo hi\n' },
      {
        path: 'tests/data.bin',
        content: Buffer.from([0, 1, 2]).toString('base64'),
        base64: true,
      },
    ]);
    if ('error' in zipped) throw new Error(zipped.error);
    const files = unzipSync(zipped.zip);
    expect(Object.keys(files).sort()).toEqual(['run.sh', 'tests/data.bin']);
    expect(strFromU8(files['run.sh'])).toBe('echo hi\n');
    expect([...files['tests/data.bin']]).toEqual([0, 1, 2]);
  });

  it('refuses duplicates, bad paths and too much', () => {
    expect(
      zipGraderFiles([
        { path: 'a', content: '' },
        { path: './a', content: '' },
      ]),
    ).toEqual({ error: 'a is listed twice' });
    expect(zipGraderFiles([{ path: '../a', content: '' }])).toHaveProperty(
      'error',
    );
    expect(zipGraderFiles([])).toHaveProperty('error');
    expect(
      zipGraderFiles([
        { path: 'big', content: 'x'.repeat(MAX_PUSHED_BYTES + 1) },
      ]),
    ).toHaveProperty('error');
  });
});

describe('htmlToText on repetitive input', () => {
  it.each(['<', '<li', ' ', '<br ', '&'])('stays fast for %j', (piece) => {
    const started = Date.now();
    htmlToText(`<b>${piece.repeat(500_000)}x`);
    expect(Date.now() - started).toBeLessThan(2_000);
  });
});
