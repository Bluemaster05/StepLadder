import { spawnSync } from 'child_process';
import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { PREPARE_SCRIPT } from './prepareScript';
import {
  prepareScriptArgs,
  studentPrepareScriptArgs,
} from './prepareWorkspace';
import type { ResolvedGraderConfig } from '../grader-configs/graderConfigStore';
import {
  buildZip,
  exists,
  listTree,
  makeConfig,
  type ZipEntry,
} from '../test-utils/zipFixtures';

const TESTING_ZIPS = path.resolve(__dirname, '../../test/testingZips');

// The script runs inside the grading container; here it runs on the host's Python against
// temp folders standing in for the container's paths
function findPython(): string | null {
  for (const candidate of ['python3', 'python']) {
    const probe = spawnSync(
      candidate,
      ['-c', 'import sys; print(sys.version_info[0])'],
      {
        encoding: 'utf8',
      },
    );
    if (probe.status === 0 && probe.stdout.trim() === '3') return candidate;
  }
  return null;
}
const python = findPython();

describe.skipIf(!python)(
  'PREPARE_SCRIPT (runs inside the grading container)',
  () => {
    let root: string;
    let workspace: string;
    let inputDir: string;

    beforeEach(async () => {
      root = await fs.mkdtemp(path.join(os.tmpdir(), 'prepare-script-'));
      workspace = path.join(root, 'workspace');
      inputDir = path.join(root, 'input');
      await fs.mkdir(workspace);
      await fs.mkdir(inputDir);
      await fs.writeFile(path.join(inputDir, 'input.json'), '{"points": 10}');
    });

    afterEach(async () => {
      await fs.rm(root, { recursive: true, force: true });
    });

    async function zipFile(name: string, entries: ZipEntry[]) {
      const zipPath = path.join(root, name);
      await fs.writeFile(zipPath, buildZip(entries));
      return zipPath;
    }

    interface RunOptions {
      config?: Partial<ResolvedGraderConfig>;
      graderZip?: string;
      studentZip?: string | null;
      studentFile?: { hostPath: string; name: string };
      textAnswer?: string;
      maxUnzippedBytes?: number;
      maxEntries?: number;
      /** Lay out a student container instead (see gradingPair.ts). */
      studentOnly?: boolean;
    }

    /** Run the script the way the container does, with host paths in place of mounts. */
    async function run(options: RunOptions = {}) {
      const config = makeConfig(options.config);
      const graderZip =
        options.graderZip ?? path.join(TESTING_ZIPS, 'basic-grader.zip');
      const studentZip =
        options.studentZip === undefined
          ? path.join(TESTING_ZIPS, 'submission.zip')
          : options.studentZip;
      const hasTextAnswer = options.textAnswer !== undefined;
      if (hasTextAnswer) {
        await fs.writeFile(
          path.join(inputDir, 'answer.txt'),
          options.textAnswer!,
        );
      }

      const args = (
        options.studentOnly ? studentPrepareScriptArgs : prepareScriptArgs
      )(
        {
          jobDir: inputDir,
          graderZip,
          studentZip,
          studentFile: options.studentFile ?? null,
          hasTextAnswer,
        },
        config,
        options.maxUnzippedBytes ?? 10 * 1024 * 1024,
        options.maxEntries ?? 1000,
        // Handing files to the grader user needs root and Linux; covered by the Docker smoke test
        null,
      );
      const hostArgs = {
        ...args,
        workspace,
        graderZip: args.graderZip && graderZip,
        studentZip,
        inputFrom: args.inputFrom && path.join(inputDir, 'input.json'),
        textAnswer: args.textAnswer && {
          ...args.textAnswer,
          from: path.join(inputDir, 'answer.txt'),
        },
        studentFile: args.studentFile && {
          ...args.studentFile,
          from: options.studentFile!.hostPath,
        },
      };
      const result = spawnSync(
        python!,
        ['-c', PREPARE_SCRIPT, JSON.stringify(hostArgs)],
        { encoding: 'utf8' },
      );
      return {
        status: result.status,
        reason: result.stderr.trim().split('\n').at(-1) ?? '',
      };
    }

    it('lays out a file submission with the default config', async () => {
      const result = await run();

      expect(result.status).toBe(0);
      expect(await listTree(workspace)).toEqual([
        'out/',
        'student/',
        'student/index.js',
        'teachers/',
        'teachers/assignment.json',
        'teachers/run.sh',
        'teachers/tests.js',
      ]);
      expect(
        await fs.readFile(
          path.join(workspace, 'teachers/assignment.json'),
          'utf8',
        ),
      ).toBe('{"points": 10}');
    });

    it('lays out only the submission in a student container', async () => {
      const result = await run({ studentOnly: true, textAnswer: 'mine' });

      expect(result).toEqual({ status: 0, reason: '' });
      expect(await listTree(workspace)).toEqual([
        'student/',
        'student/answer.txt',
        'student/index.js',
      ]);
    });

    it('keeps the zip folders when unwrapSingleFolder is off', async () => {
      await run({ config: { unwrapSingleFolder: false } });
      expect(
        await exists(path.join(workspace, 'student/submission/index.js')),
      ).toBe(true);
      expect(
        await exists(path.join(workspace, 'teachers/basic-grader/run.sh')),
      ).toBe(true);
    });

    it('unwraps nested single folders repeatedly', async () => {
      const studentZip = await zipFile('nested.zip', [
        { name: 'a/' },
        { name: 'a/b/' },
        { name: 'a/b/main.js', data: 'x' },
      ]);
      await run({ studentZip });
      expect(await listTree(path.join(workspace, 'student'))).toEqual([
        'main.js',
      ]);
    });

    it('does not unwrap a zip with several top-level entries', async () => {
      const studentZip = await zipFile('flat.zip', [
        { name: 'src/' },
        { name: 'src/a.js', data: 'a' },
        { name: 'README.md', data: 'readme' },
      ]);
      await run({ studentZip });
      expect(await listTree(path.join(workspace, 'student'))).toEqual([
        'README.md',
        'src/',
        'src/a.js',
      ]);
    });

    it('does not unwrap a zip whose only entry is a file', async () => {
      const studentZip = await zipFile('one-file.zip', [
        { name: 'answer.py', data: 'print(1)' },
      ]);
      await run({ studentZip });
      expect(await listTree(path.join(workspace, 'student'))).toEqual([
        'answer.py',
      ]);
    });

    it('unwraps a single folder that contains a same-named folder', async () => {
      const studentZip = await zipFile('same-name.zip', [
        { name: 'app/' },
        { name: 'app/app/' },
        { name: 'app/app/main.js', data: 'x' },
      ]);
      expect((await run({ studentZip })).status).toBe(0);
      expect(await listTree(path.join(workspace, 'student'))).toEqual([
        'main.js',
      ]);
    });

    it('keeps a same-named folder that has siblings', async () => {
      const studentZip = await zipFile('same-name-siblings.zip', [
        { name: 'app/' },
        { name: 'app/app/' },
        { name: 'app/app/main.js', data: 'x' },
        { name: 'app/README.md', data: 'readme' },
      ]);
      await run({ studentZip });
      expect(await listTree(path.join(workspace, 'student'))).toEqual([
        'README.md',
        'app/',
        'app/main.js',
      ]);
    });

    it('copies a text answer into the student folder', async () => {
      const result = await run({
        studentZip: null,
        textAnswer: '<p>my answer</p>\nline 2',
        config: { textAnswerFileName: 'nested/answer.html' },
      });
      expect(result.status).toBe(0);
      expect(
        await fs.readFile(
          path.join(workspace, 'student/nested/answer.html'),
          'utf8',
        ),
      ).toBe('<p>my answer</p>\nline 2');
    });

    it('copies a file submission into the student folder as is', async () => {
      const hostPath = path.join(root, 'upload.bin');
      await fs.writeFile(hostPath, 'png bytes');
      const result = await run({
        studentZip: null,
        studentFile: { hostPath, name: 'diagram.png' },
      });
      expect(result.status).toBe(0);
      expect(await listTree(path.join(workspace, 'student'))).toEqual([
        'diagram.png',
      ]);
    });

    it('leaves the student folder empty when there is nothing to submit', async () => {
      await run({ studentZip: null });
      expect(await listTree(path.join(workspace, 'student'))).toEqual([]);
    });

    it('honours custom config paths', async () => {
      const result = await run({
        config: {
          studentDir: 'work/student',
          graderDir: 'grader',
          inputFilePath: 'meta/input.json',
          outputFilePath: 'results/score.json',
          reportFilePath: 'results/report.txt',
        },
      });
      expect(result.status).toBe(0);
      expect(await exists(path.join(workspace, 'work/student/index.js'))).toBe(
        true,
      );
      expect(await exists(path.join(workspace, 'grader/run.sh'))).toBe(true);
      expect(await exists(path.join(workspace, 'meta/input.json'))).toBe(true);
      expect(await exists(path.join(workspace, 'results'))).toBe(true);
    });

    it('removes output and report files the zips tried to supply', async () => {
      const studentZip = await zipFile('cheat.zip', [
        { name: 'out/' },
        { name: 'out/out.json', data: '{"score": 100}' },
        { name: 'report.txt', data: 'fake' },
      ]);
      await run({
        studentZip,
        config: {
          studentDir: '.',
          outputFilePath: 'out/out.json',
          reportFilePath: 'report.txt',
        },
      });
      expect(await exists(path.join(workspace, 'out/out.json'))).toBe(false);
      expect(await exists(path.join(workspace, 'report.txt'))).toBe(false);
      expect(await exists(path.join(workspace, 'out'))).toBe(true);
    });

    it('removes a result path the student zip turned into a folder', async () => {
      const studentZip = await zipFile('dir-cheat.zip', [
        { name: 'out/' },
        { name: 'out/out.json/' },
        { name: 'out/out.json/x', data: 'x' },
      ]);
      await run({ studentZip, config: { studentDir: '.' } });
      expect(await exists(path.join(workspace, 'out/out.json'))).toBe(false);
    });

    it('skips zip entries that would escape the workspace (zip slip)', async () => {
      const studentZip = await zipFile('slip.zip', [
        { name: '../../escaped.txt', data: 'slip' },
        { name: 'ok.txt', data: 'ok' },
      ]);
      const result = await run({ studentZip });
      expect(result.status).toBe(0);
      expect(await exists(path.join(root, 'escaped.txt'))).toBe(false);
      expect(await exists(path.join(path.dirname(root), 'escaped.txt'))).toBe(
        false,
      );
      // extractall keeps the entry, with the ".." parts dropped, inside the folder
      expect(await exists(path.join(workspace, 'student', 'escaped.txt'))).toBe(
        true,
      );
    });

    it('refuses a zip that unpacks to more than the limit, before unpacking it', async () => {
      const studentZip = await zipFile('bomb.zip', [
        { name: 'big.bin', data: 'x'.repeat(5000) },
      ]);
      const result = await run({ studentZip, maxUnzippedBytes: 4096 });

      expect(result.status).toBe(2);
      expect(result.reason).toBe(
        'The submission is too large once unzipped (more than 0 MB)',
      );
      expect(await exists(path.join(workspace, 'student/big.bin'))).toBe(false);
    });

    it('counts both zips against the same limit', async () => {
      const graderZip = await zipFile('grader.zip', [
        { name: 'run.sh', data: 'x'.repeat(3000) },
      ]);
      const studentZip = await zipFile('work.zip', [
        { name: 'main.js', data: 'y'.repeat(3000) },
      ]);
      const result = await run({
        graderZip,
        studentZip,
        maxUnzippedBytes: 5000,
      });
      expect(result.status).toBe(2);
      expect(result.reason).toMatch(
        /^The submission is too large once unzipped/,
      );
    });

    it('refuses a zip with too many entries', async () => {
      const studentZip = await zipFile('many.zip', [
        { name: 'a.txt', data: 'a' },
        { name: 'b.txt', data: 'b' },
        { name: 'c.txt', data: 'c' },
        { name: 'd.txt', data: 'd' },
      ]);
      // The default grader zip has 3 entries, so it fits
      const result = await run({ studentZip, maxEntries: 3 });
      expect(result.status).toBe(2);
      expect(result.reason).toBe(
        'The submission has too many files (more than 3)',
      );
    });

    it('reports a file that is not a zip', async () => {
      const studentZip = path.join(root, 'not-a-zip.zip');
      await fs.writeFile(studentZip, 'definitely not a zip');
      const result = await run({ studentZip });
      expect(result.status).toBe(1);
      expect(result.reason).toBe('The submission is not a valid zip file');
    });

    it('reports a zip whose contents are corrupt', async () => {
      const zip = buildZip([{ name: 'main.js', data: 'console.log(1)' }]);
      // Flip a data byte so the CRC check fails
      zip[30 + 'main.js'.length] ^= 0xff;
      const studentZip = path.join(root, 'corrupt.zip');
      await fs.writeFile(studentZip, zip);

      const result = await run({ studentZip });
      expect(result.status).toBe(1);
      expect(result.reason).toBe('The submission is not a valid zip file');
    });

    it('reports a missing grading file', async () => {
      const result = await run({ graderZip: path.join(root, 'missing.zip') });
      expect(result.status).toBe(1);
      expect(result.reason).toBe('The grading file is not a valid zip file');
    });

    it.each(['../outside', '/etc'])(
      'refuses a config path outside the workspace (%s)',
      async (studentDir) => {
        const result = await run({ config: { studentDir } });
        expect(result.status).toBe(1);
        expect(result.reason).toBe(
          `Config path "${studentDir}" is outside the workspace`,
        );
      },
    );
  },
);
