import { spawnSync } from 'child_process';
import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  HELPER_READY_SCRIPT,
  SUBMISSION_HELPER_SCRIPT,
  submissionCommand,
} from './submissionScripts';

// What needs real containers is in gradingPair.docker.spec.ts. The helper kills every
// process it can, so it must never be run on this machine
const python = ['python3', 'python'].find(
  (name) => spawnSync(name, ['-c', 'import argparse']).status === 0,
);

describe.skipIf(!python)('the submission scripts', () => {
  let dir: string;
  let command: string;

  beforeAll(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'submission-command-'));
    command = path.join(dir, 'submission');
    await fs.writeFile(
      command,
      submissionCommand(path.join(dir, 'missing.sock')),
    );
  });

  afterAll(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  const submission = (...args: string[]) =>
    spawnSync(python!, ['-I', '-S', command, ...args], {
      cwd: dir,
      encoding: 'utf8',
      input: '',
    });

  it.each([
    ['helper', SUBMISSION_HELPER_SCRIPT],
    ['ready', HELPER_READY_SCRIPT],
    ['command', submissionCommand('/x')],
  ])('are valid Python with Unix line endings: %s', (_name, source) => {
    const compiled = spawnSync(
      python!,
      ['-c', 'import sys; compile(sys.stdin.read(), "script", "exec")'],
      { input: source, encoding: 'utf8' },
    );
    expect(compiled.stderr).toBe('');
    expect(source).not.toContain('\r');
  });

  // argparse exits before anything that only works on Linux
  describe.skipIf(process.platform === 'win32')('the command', () => {
    it.each([
      [[], 'required: action'],
      [['run'], 'after --'],
      [['run', '--'], 'after --'],
      [['run', 'python3', 'x.py'], 'unrecognized arguments'],
      [['run', '--timeout', '0', '--', 'x'], 'invalid seconds value'],
      [['run', '--timeout', 'nan', '--', 'x'], 'invalid seconds value'],
      [['run', '--max-output', '-1', '--', 'x'], 'invalid size value'],
      [['run', '--env', 'NOVALUE', '--', 'x'], 'invalid variable value'],
      [['put', 'one'], 'required: path'],
      [['get', 'one'], 'required: file'],
    ])('explains %j and exits 125', (args, message) => {
      const result = submission(...args);
      expect(result.stderr).toContain(message);
      expect(result.status).toBe(125);
    });

    it("reports a run as lost when the student's container is gone", async () => {
      const status = path.join(dir, 'status.json');
      await fs.writeFile(status, '{"status": "exited", "exitCode": 0}');
      const result = submission('run', '--status', status, '--', 'true');

      expect(result.status).toBe(125);
      expect(JSON.parse(await fs.readFile(status, 'utf8'))).toMatchObject({
        status: 'lost',
        exitCode: null,
        timedOut: false,
      });
    });

    it("doesn't run anything when the status can't be written", () => {
      const result = submission('run', '--status', 'no/dir', '--', 'true');
      expect(result.status).toBe(125);
      expect(result.stderr).toContain("can't write the status file");
    });

    it('leaves no partial file when get fails', async () => {
      expect(submission('get', 'a', 'b').status).toBe(125);
      expect((await fs.readdir(dir)).filter((name) => /^b/.test(name))).toEqual(
        [],
      );
    });
  });
});
