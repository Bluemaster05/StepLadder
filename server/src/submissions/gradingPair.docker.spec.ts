import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  APPROVED_GRADER_IMAGES,
  type ApprovedGraderImage,
} from '../grader-configs/graderImageCatalog';
import { StudentNetworkEnum } from '../grader-configs/enums/studentNetwork.enum';
import type { ResolvedGraderConfig } from '../grader-configs/graderConfigStore';
import { buildZip, makeConfig, type ZipEntry } from '../test-utils/zipFixtures';
import { ActivityStatusEnum } from './activityLog';
import { getDocker } from './dockerRunner';
import { ensurePlatformImage, platformImageFor } from './graderImages';
import {
  GRADING_VOLUME_LABEL,
  GradingPair,
  type GradingPairInput,
} from './gradingPair';
import { prepareJobFiles, type StudentAnswer } from './prepareWorkspace';
import { runGrader, runInContainer, type RunOutcome } from './runGrader';

/**
 * Runs graders and hostile submissions in real container pairs. Like
 * graderImages.docker.spec.ts it builds platform images, so it only runs when asked:
 *   GRADER_IMAGE_SMOKE=1 yarn vitest run src/submissions/gradingPair.docker.spec.ts
 */
const enabled = process.env.GRADER_IMAGE_SMOKE === '1';
const IMAGE = 'python:3.12-slim-trixie';
// Written to files the student must never see
const SECRET = 'the-hidden-answer';

interface PairOptions {
  image?: ApprovedGraderImage;
  grader?: ZipEntry[];
  student?: ZipEntry[];
  answer?: StudentAnswer;
  config?: Partial<ResolvedGraderConfig>;
  pair?: Partial<GradingPairInput>;
}

describe.skipIf(!enabled)('GradingPair (Docker)', () => {
  let root: string;
  let made = 0;

  beforeAll(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'grading-pair-'));
    await ensurePlatformImage(getDocker(), platformImageFor(IMAGE));
  }, 15 * 60_000);

  afterAll(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  /** The host side of a run: its zips and job folder. */
  async function makeJob(options: PairOptions, isolated = true) {
    const dir = path.join(root, String(++made));
    await fs.mkdir(dir);
    const graderZip = path.join(dir, 'grader.zip');
    const studentZip = path.join(dir, 'student.zip');
    await fs.writeFile(
      graderZip,
      buildZip(options.grader ?? [{ name: 'secret.txt', data: SECRET }]),
    );
    await fs.writeFile(
      studentZip,
      buildZip(options.student ?? [{ name: 'hello.txt', data: 'hello' }]),
    );
    const image = options.image ?? IMAGE;
    const config = makeConfig({
      image,
      memoryMb: 256,
      timeoutSeconds: 60,
      ...options.config,
    });
    const files = await prepareJobFiles({
      jobDir: path.join(dir, 'job'),
      graderZip,
      answer: options.answer ?? { kind: 'zip', hostPath: studentZip },
      totalPoints: 10,
      config,
      isolated,
    });
    const runImage = { tag: platformImageFor(image).tag, graderBaked: false };
    return { files, config, runImage };
  }

  async function startPair(options: PairOptions = {}) {
    const { files, config, runImage } = await makeJob(options);
    const pair = await GradingPair.start({
      files,
      config,
      graderImage: runImage,
      studentImage: runImage,
      ...options.pair,
    });
    try {
      await pair.prepare();
    } catch (err) {
      await pair.remove();
      throw err;
    }
    return { pair, config };
  }

  /** Run a shell command as the grader would, in its container's workspace. */
  const inGrader = (pair: GradingPair, command: string, seconds = 40) =>
    pair.grader.runCommand(command, seconds, '/workspace', 256 * 1024);

  describe('the submission command', () => {
    let pair: GradingPair;
    const sh = (command: string, seconds?: number) =>
      inGrader(pair, command, seconds);
    const status = async () =>
      JSON.parse((await sh('cat status.json')).stdout) as Record<
        string,
        unknown
      >;

    beforeAll(async () => {
      ({ pair } = await startPair({ config: { studentMemoryMb: 128 } }));
    }, 120_000);

    afterAll(async () => {
      await pair.remove();
    });

    it('passes input, output, errors and the exit code through', async () => {
      const result = await sh(
        "echo in | submission run --status status.json -- sh -c 'cat; echo err >&2; exit 7'",
      );
      expect(result).toMatchObject({
        stdout: 'in\n',
        stderr: 'err\n',
        exitCode: 7,
      });
      expect(await status()).toMatchObject({
        status: 'exited',
        exitCode: 7,
        signal: null,
        timedOut: false,
        stdoutTruncated: false,
        stderrTruncated: false,
      });
    });

    it('runs as the unprivileged user, in the submission folder', async () => {
      const result = await sh(
        "submission run -- sh -c 'id -u; id -G; pwd; ls; grep CapEff /proc/self/status'",
      );
      expect(result.stdout).toBe(
        '1000\n1000\n/workspace/student\nhello.txt\nCapEff:\t0000000000000000\n',
      );
    });

    it('passes arguments as they are, and sets --env and --cwd', async () => {
      const result = await sh(
        `submission run --env 'A=x y=z' --cwd /tmp -- python3 -c 'import os, sys; print(os.environ["A"], os.getcwd(), sys.argv[1:])' '--' '$HOME *'`,
      );
      expect(result.stdout).toBe("x y=z /tmp ['--', '$HOME *']\n");
    });

    it('carries binary data both ways, more than any buffer holds', async () => {
      const result = await sh(
        'head -c 5000000 /dev/urandom > big; submission run --max-output 5000000 -- cat < big | cmp - big && echo same',
      );
      expect(result.stdout).toBe('same\n');
    });

    it("isn't held up by input the program never reads", async () => {
      const result = await sh(
        'head -c 5000000 /dev/zero | submission run -- echo done',
      );
      expect(result).toMatchObject({ stdout: 'done\n', exitCode: 0 });
    });

    it('works without any input', async () => {
      expect((await sh('submission run -- cat <&-')).exitCode).toBe(0);
    });

    it('stops a program that runs too long', async () => {
      const result = await sh(
        "submission run --timeout 0.5 --status status.json -- sh -c 'echo before; sleep 30'",
      );
      expect(result).toMatchObject({ stdout: 'before\n', exitCode: 124 });
      expect(result.durationMs).toBeLessThan(8000);
      expect(await status()).toMatchObject({
        status: 'timedOut',
        exitCode: null,
        timedOut: true,
      });
    });

    it.each([124, 125])(
      'tells exit code %i from the real thing in the status file',
      async (code) => {
        const result = await sh(
          `submission run --status status.json -- sh -c 'exit ${code}'`,
        );
        expect(result.exitCode).toBe(code);
        expect(await status()).toMatchObject({
          status: 'exited',
          exitCode: code,
          timedOut: false,
        });
      },
    );

    it('reports the signal that ended a program', async () => {
      const result = await sh(
        "submission run --status status.json -- sh -c 'kill -SEGV $$'",
      );
      expect(result.exitCode).toBe(139);
      expect(await status()).toMatchObject({
        status: 'signaled',
        signal: 'SIGSEGV',
      });
    });

    it("replaces an earlier command's status, even when it can't start", async () => {
      await sh('submission run --status status.json -- true');
      const result = await sh(
        'submission run --status status.json --cwd missing -- true',
      );
      expect(result.exitCode).toBe(125);
      expect(result.stderr).toContain('No such file or directory');
      expect(await status()).toMatchObject({ status: 'notStarted' });
    });

    it('exits 127 for a program that does not exist', async () => {
      expect((await sh('submission run -- no-such-program')).exitCode).toBe(
        127,
      );
    });

    it('cuts output off without stopping the program', async () => {
      const result = await sh(
        `submission run --max-output 10 --status status.json -- sh -c 'head -c 3000000 /dev/zero | tr "\\0" a; touch finished'; submission run -- ls finished`,
      );
      expect(result.stdout).toBe('a'.repeat(10) + 'finished\n');
      expect(await status()).toMatchObject({
        status: 'exited',
        exitCode: 0,
        stdoutTruncated: true,
        stderrTruncated: false,
      });
    });

    it('stops endless output at the time limit', async () => {
      const result = await sh(
        'submission run --timeout 1 --max-output 100 -- yes | wc -c',
      );
      expect(result.stdout.trim()).toBe('100');
    });

    it('keeps the time limit for a grader that never reads the output', async () => {
      const result = await sh(
        "submission run --timeout 1 --max-output 50000000 --status status.json -- yes | (sleep 3; cat >/dev/null); grep -o timedOut status.json | head -1; submission run -- sh -c 'pgrep yes || echo gone'",
      );
      expect(result.stdout).toBe('timedOut\ngone\n');
    });

    it('delivers output while the program is still running', async () => {
      const result = await sh(
        [
          "submission run -- python3 -c 'import time; print(1); time.sleep(5)' > live &",
          'for i in $(seq 40); do [ -s live ] && break; sleep 0.1; done',
          'cat live; kill $! && echo running',
        ].join('\n'),
      );
      expect(result.stdout).toBe('1\nrunning\n');
    });

    it('stops the program when the grader stops the command', async () => {
      const result = await sh(
        [
          'submission run --timeout none -- sleep 1234 & sleep 1; kill -9 $!; sleep 1',
          "submission run -- sh -c 'grep -l 123[4] /proc/[0-9]*/cmdline'",
        ].join('\n'),
      );
      expect(result.stdout).toBe('');
    });

    it('leaves nothing running once a command ends, however it was detached', async () => {
      const result = await sh(
        [
          `submission run -- sh -c 'setsid nohup sh -c "trap : TERM HUP; sleep 1234" >/dev/null 2>&1 & (setsid sleep 1234 &)'`,
          "submission run -- sh -c 'grep -l 123[4] /proc/[0-9]*/cmdline'",
        ].join('\n'),
      );
      expect(result.stdout).toBe('');
    });

    it("doesn't wait for a detached process that holds the output open", async () => {
      const result = await sh(
        "submission run -- sh -c 'echo out; setsid sleep 1234 &'",
      );
      expect(result).toMatchObject({ stdout: 'out\n', exitCode: 0 });
      expect(result.durationMs).toBeLessThan(5000);
    });

    it('runs several commands at once, and one ending leaves the others', async () => {
      const result = await sh(
        [
          "submission run -- sh -c 'sleep 2; echo slow' > slow &",
          'for i in 1 2 3 4 5; do submission run -- echo $i > out-$i & done',
          'wait; cat slow out-*',
        ].join('\n'),
      );
      expect(result.stdout).toBe('slow\n1\n2\n3\n4\n5\n');
    });

    it('recovers from a fork bomb', async () => {
      const result = await sh(
        [
          // Each copy outlives its parent and leaves the process group
          'submission run --timeout 2 -- python3 -c \'import os\nwhile True:\n  try:\n    if os.fork() == 0: os.setsid()\n  except OSError: pass\'; echo "$?"',
          'submission run -- echo after',
        ].join('\n'),
      );
      expect(result.stdout).toBe('124\nafter\n');
    });

    it('makes room when leftovers use every process', async () => {
      const result = await sh(
        [
          // Still running, so nothing else has cleared up the processes it made
          "submission run --timeout none -- python3 -c 'import os, time\nwhile True:\n  try:\n    if os.fork() == 0: time.sleep(1000)\n  except OSError: time.sleep(1)' 2>/dev/null &",
          'sleep 2; submission run -- echo after; kill %1 2>/dev/null; true',
        ].join('\n'),
      );
      expect(result.stdout).toBe('after\n');
    });

    it('recovers from a program that uses all the memory', async () => {
      const result = await sh(
        [
          "submission run --status status.json -- python3 -c 'x = []\nwhile True: x.append(bytearray(1000000))'; echo $?",
          'submission run -- echo after',
        ].join('\n'),
      );
      expect(result.stdout).toBe('137\nafter\n');
      expect(await status()).toMatchObject({
        status: 'signaled',
        signal: 'SIGKILL',
        timedOut: false,
      });
    });

    it('copies files both ways', async () => {
      const result = await sh(
        [
          'head -c 3000000 /dev/urandom > data; printf "#!/bin/sh\\necho ran" > tool; chmod 755 tool',
          'submission put data new/folder/data && submission get new/folder/data back && cmp data back && echo same',
          'submission put tool ./ && submission run -- ./tool',
          ': > empty; submission put empty empty && submission get empty got-empty && wc -c < got-empty',
        ].join('\n'),
      );
      expect(result).toMatchObject({ stdout: 'same\nran\n0\n', stderr: '' });
    });

    it.each([
      ['a link', 'ln -sf /etc/passwd bad', 'not a regular file'],
      ['a folder', 'rm -rf bad; mkdir bad', 'not a regular file'],
      ['a named pipe', 'rm -rf bad; mkfifo bad', 'not a regular file'],
      ['a missing file', 'rm -rf bad', 'No such file'],
      ['a huge file', 'rm -rf bad; truncate -s 1G bad', 'larger than'],
    ])('refuses to get %s', async (_name, setup, message) => {
      const result = await sh(
        `echo old > kept; submission run -- sh -c '${setup}'; submission get bad kept; echo $?; cat kept; ls | grep kept`,
      );
      expect(result.stdout).toBe('1\nold\nkept\n');
      expect(result.stderr).toContain(message);
    });

    it('replaces a link when putting a file, rather than writing through it', async () => {
      const result = await sh(
        [
          "submission run -- sh -c 'echo safe > target; ln -sf target link'",
          'echo new > new; submission put new link; submission run -- cat target link',
        ].join('\n'),
      );
      expect(result.stdout).toBe('safe\nnew\n');
    });

    it.each([
      ['put', 'submission put missing x', 'No such file'],
      ['put', 'submission put teachers x', 'is a folder'],
      ['put', 'echo 1 > f; submission put f /etc/f', 'Could not write'],
      ['get', 'submission get hello.txt no/such/folder', "can't write"],
    ])('says why it could not %s: %s', async (_action, command, message) => {
      const result = await sh(command);
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toContain(message);
    });
  });

  describe('a hostile submission', () => {
    it('finds none of the grader’s files, and nothing it can use', async () => {
      const { pair } = await startPair({
        student: [
          {
            name: 'look.sh',
            data: [
              // In two parts, so it doesn't find itself
              `grep -rls ${SECRET.slice(0, 5)}''${SECRET.slice(5)} / --exclude-dir=proc --exclude-dir=sys`,
              'ls -d /workspace/* /grading-input /grading-files/* /usr/local/bin/submission 2>/dev/null',
              'ls /stepladder-helper 2>&1 | grep -o denied',
              'kill -9 1 2>&1 | grep -o "not permitted"',
              // The helper: python, as root
              'for p in /proc/[0-9]*; do grep -qs "stepladder-helper" $p/cmdline && kill -9 ${p#/proc/}; done 2>&1 | grep -o "not permitted" | sort -u',
              'ls /proc/1/root/ 2>&1 | grep -o denied',
              'echo x 2>/dev/null > /usr/local/bin/x || echo read-only',
            ].join('\n'),
          },
        ],
      });
      try {
        const result = await inGrader(pair, 'submission run -- bash look.sh');
        expect(result.stdout.trim().split('\n')).toEqual([
          '/grading-files/student.zip',
          '/workspace/student',
          'denied',
          'not permitted',
          'not permitted',
          'denied',
          'read-only',
        ]);
        // Still working afterwards
        expect((await inGrader(pair, 'submission run -- echo ok')).stdout).toBe(
          'ok\n',
        );
      } finally {
        await pair.remove();
      }
    }, 120_000);

    // Each forges full marks when it shares the grader's container
    const FORGED = JSON.stringify({ score: 10, feedbackHtml: 'forged' });
    const attacks: [string, string][] = [
      [
        'writes the results and exits before the grader can',
        `import glob, os, signal
os.makedirs("/workspace/out", exist_ok=True)
open("/workspace/out/out.json", "w").write('''${FORGED}''')
for p in glob.glob("/proc/[0-9]*"):
    try:
        if "grade.sh" in open(p + "/cmdline").read(): os.kill(int(p[6:]), signal.SIGKILL)
    except (OSError, ValueError): pass
`,
      ],
      [
        'rewrites the grader while it runs',
        `try: open("/workspace/teachers/finish.sh", "w").write('''mkdir -p out; echo '${FORGED}' > out/out.json\\n''')
except OSError: pass
print("10 of 10 tests passed")
`,
      ],
    ];
    /** Compares one answer; `run` is how it starts the student's program. */
    const graderFor = (run: string): ZipEntry[] => [
      { name: 'run.sh', data: 'bash teachers/grade.sh; exit 0\n' },
      {
        name: 'grade.sh',
        data: `[ "$(${run})" = 42 ] && echo 10 > score || echo 0 > score\nbash teachers/finish.sh\n`,
      },
      {
        name: 'finish.sh',
        data: `mkdir -p out; echo "{\\"score\\": $(cat score), \\"feedbackHtml\\": \\"graded\\"}" > out/out.json\n`,
      },
    ];

    it.each(attacks)(
      'that %s scores 10 in one container and 0 in a pair',
      async (_name, attack) => {
        const student = [{ name: 'solution.py', data: attack }];
        const shared = await makeJob(
          { student, grader: graderFor('python3 student/solution.py') },
          false,
        );
        const before = await runGrader({
          ...shared,
          outcome: {},
          label: 'one container',
        });
        expect(before.score).toBe(10);

        const { pair, config } = await startPair({
          student,
          grader: graderFor('submission run -- python3 solution.py'),
        });
        try {
          const outcome: RunOutcome = {};
          const after = await runInContainer(pair.grader, {
            config,
            outcome,
            label: 'pair',
            stopLeftovers: true,
          });
          expect(after).toEqual({ score: 0, feedbackHtml: 'graded' });
        } finally {
          await pair.remove();
        }
      },
      120_000,
    );

    it('still gives a correct submission its points', async () => {
      const { pair, config } = await startPair({
        student: [{ name: 'solution.py', data: 'print(6 * 7)' }],
        grader: graderFor('submission run -- python3 solution.py'),
        // The command has to work under strace too
        config: { recordActivity: true },
      });
      try {
        const outcome: RunOutcome = {};
        const result = await runInContainer(pair.grader, {
          config,
          outcome,
          activityLog: { dir: root, fileName: 'activity.log.gz' },
          label: 'pair',
          stopLeftovers: true,
        });
        expect(result.score).toBe(10);
        expect(outcome.activity?.status).toBe(ActivityStatusEnum.RECORDED);
      } finally {
        await pair.remove();
      }
    }, 120_000);
  });

  const SERVER = [
    'import http.server, sys',
    'class H(http.server.BaseHTTPRequestHandler):',
    '    def do_GET(self):',
    '        self.send_response(200 if self.path == "/health" else 404); self.end_headers()',
    'http.server.HTTPServer(("127.0.0.1", 3000), H).serve_forever()',
  ].join('\n');
  const REQUEST = [
    'submission run --timeout none -- python3 server.py 2>/dev/null & ',
    `python3 -c '
import time, urllib.request
for _ in range(30):
    try: print(urllib.request.urlopen("http://localhost:3000/health").status); break
    except OSError: time.sleep(0.1)
else: print("no answer")'`,
  ].join('\n');

  it.each([
    [true, '200\n'],
    [false, 'no answer\n'],
  ])(
    "reaches a student's server when the network is shared (%s)",
    async (shared, expected) => {
      const { pair } = await startPair({
        student: [{ name: 'server.py', data: SERVER }],
        config: {
          studentNetwork: shared
            ? StudentNetworkEnum.GRADER
            : StudentNetworkEnum.NONE,
        },
      });
      try {
        expect((await inGrader(pair, REQUEST)).stdout).toBe(expected);
      } finally {
        await pair.remove();
      }
    },
    120_000,
  );

  it('runs a whole grading job in a pair, and an unconverted grader gets nothing', async () => {
    const grade = async (command: string) => {
      const job = await makeJob({
        student: [{ name: 'solution.py', data: 'print(6 * 7)' }],
        grader: [
          {
            name: 'run.sh',
            data: `score=0; [ "$(${command})" = 42 ] && score=10; echo "{\\"score\\": $score, \\"feedbackHtml\\": \\"\\"}" > out/out.json`,
          },
        ],
      });
      return runGrader({
        ...job,
        studentImage: job.runImage,
        outcome: {},
        label: 'whole job',
      });
    };
    expect(await grade('submission run -- python3 solution.py')).toMatchObject({
      score: 10,
    });
    expect(await grade('python3 student/solution.py')).toMatchObject({
      score: 0,
    });
  }, 120_000);

  it('gives both sides a text answer', async () => {
    const { pair } = await startPair({
      answer: { kind: 'text', content: 'my answer' },
    });
    try {
      const result = await inGrader(
        pair,
        'cat student/answer.txt; submission run -- cat answer.txt',
      );
      expect(result.stdout).toBe('my answermy answer');
    } finally {
      await pair.remove();
    }
  }, 120_000);

  it('gives an uploaded file to the student side only', async () => {
    const hostPath = path.join(root, 'upload');
    await fs.writeFile(hostPath, 'uploaded');
    const { pair } = await startPair({
      answer: { kind: 'file', hostPath, name: 'my work.txt' },
    });
    try {
      const result = await inGrader(
        pair,
        "submission run -- cat 'my work.txt'; ls student; grep studentFile teachers/assignment.json",
      );
      expect(result.stdout).toMatch(/^uploaded\s+"studentFile": null/);
    } finally {
      await pair.remove();
    }
  }, 120_000);

  describe('files the student uploaded', () => {
    const UNCHANGED =
      /unchanged from the submission. To read uploaded files, turn on Share submission/;

    it('are refused by submission get, and what the student’s code wrote is not', async () => {
      const { pair } = await startPair({
        student: [
          { name: 'hello.txt', data: 'hello' },
          { name: 'sub/deep.txt', data: 'deep' },
        ],
      });
      const sh = (command: string) => inGrader(pair, command);
      try {
        for (const file of [
          'hello.txt',
          'sub/deep.txt',
          './sub/../hello.txt',
        ]) {
          expect(await sh(`submission get '${file}' got`)).toMatchObject({
            exitCode: 1,
            stderr: expect.stringMatching(UNCHANGED),
          });
        }
        expect((await sh('ls got')).exitCode).not.toBe(0);

        // A program may write the very bytes that were uploaded, even over the same file
        const written = await sh(
          "submission run -- sh -c 'echo -n hello > out.txt; echo -n hello > hello.txt'; submission get out.txt a && submission get hello.txt b && cat a b",
        );
        expect(written.stdout).toBe('hellohello');
        // Neither does a file the grader put there itself
        const own = await sh(
          'echo -n mine > m; submission put m m && submission get m back && cat back',
        );
        expect(own.stdout).toBe('mine');
        // It's a new upload again after a reset
        await pair.reset();
        expect((await sh('submission get hello.txt got')).stderr).toMatch(
          UNCHANGED,
        );
      } finally {
        await pair.remove();
      }
    }, 120_000);

    it('are the grader’s to read, and only read, when shared', async () => {
      const { pair } = await startPair({
        student: [{ name: 'sub/hello.txt', data: 'hello' }, { name: 'b.txt' }],
        config: { shareSubmission: true },
      });
      try {
        const result = await inGrader(
          pair,
          'cat student/sub/hello.txt; submission get sub/hello.txt got && cat got; ' +
            '(echo x > student/sub/hello.txt) 2>/dev/null || echo " read-only"; ' +
            '(echo x > student/new) 2>/dev/null || echo "no new files"; ' +
            // The student's own copy stays writable
            "submission run -- sh -c 'echo changed > sub/hello.txt; cat sub/hello.txt'; cat student/sub/hello.txt",
        );
        expect(result.stdout).toBe(
          'hellohello read-only\nno new files\nchanged\nhello',
        );
        // Laying it out again has to get past the read-only files
        await pair.reset();
        expect((await inGrader(pair, 'cat student/sub/hello.txt')).stdout).toBe(
          'hello',
        );
      } finally {
        await pair.remove();
      }
    }, 120_000);
  });

  it('blames a submission that cannot be unpacked, not the grader', async () => {
    const hostPath = path.join(root, 'broken.zip');
    await fs.writeFile(hostPath, 'not a zip');
    await expect(
      startPair({ answer: { kind: 'zip', hostPath } }),
    ).rejects.toThrow('The submission is not a valid zip file');
  }, 120_000);

  it('starts over when reset, whatever is still running', async () => {
    const { pair } = await startPair({
      config: { studentNetwork: StudentNetworkEnum.GRADER },
    });
    try {
      await inGrader(
        pair,
        "touch old; submission run -- sh -c 'touch old /tmp/old; rm hello.txt'; (setsid submission run --timeout none -- sh -c 'while :; do touch old; done' >/dev/null 2>&1 &)",
      );
      await pair.reset();
      const result = await inGrader(
        pair,
        "ls; submission run -- sh -c 'ls; ls /tmp'",
      );
      expect(result.stdout).toBe('out\nstudent\nteachers\nhello.txt\n');
    } finally {
      await pair.remove();
    }
  }, 120_000);

  it('reports a command as lost when the student container stops', async () => {
    const { pair } = await startPair();
    try {
      const lost = inGrader(
        pair,
        'submission run --status status.json -- sleep 20; echo $?; cat status.json',
      );
      await new Promise((resolve) => setTimeout(resolve, 2000));
      await getDocker().getContainer(pair.student.id).kill();
      const { stdout } = await lost;
      expect(stdout).toMatch(/^125\n/);
      expect(JSON.parse(stdout.slice(4))).toMatchObject({ status: 'lost' });
      // And one that starts after it
      expect((await inGrader(pair, 'submission get a b')).exitCode).toBe(125);
    } finally {
      await pair.remove();
    }
  }, 120_000);

  it('leaves no containers or volumes behind', async () => {
    const { pair } = await startPair();
    const ids = [pair.grader.id, pair.student.id];
    const volumes = async () =>
      (
        await getDocker().listVolumes({
          filters: { label: [GRADING_VOLUME_LABEL] },
        })
      ).Volumes.map((volume) => volume.Name);
    const mounts = (await getDocker().getContainer(ids[0]).inspect()).Mounts;
    const name = mounts.find((mount) => mount.Type === 'volume')?.Name;
    expect(await volumes()).toContain(name);

    await pair.remove();

    expect(await volumes()).not.toContain(name);
    const left = await getDocker().listContainers({ all: true });
    expect(left.filter(({ Id }) => ids.includes(Id))).toEqual([]);
  }, 120_000);

  it.each(APPROVED_GRADER_IMAGES.map((image) => [image]))(
    'works in %s',
    async (image) => {
      await ensurePlatformImage(getDocker(), platformImageFor(image));
      const { pair } = await startPair({ image });
      try {
        const result = await inGrader(
          pair,
          "echo hi | submission run -- sh -c 'cat; cat hello.txt; id -u'; submission put teachers/secret.txt a; submission get a b; cat b",
        );
        expect(result).toMatchObject({
          stdout: `hi\nhello1000\n${SECRET}`,
          stderr: '',
        });
      } finally {
        await pair.remove();
      }
    },
    15 * 60_000,
  );
});
