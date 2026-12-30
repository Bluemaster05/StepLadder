import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { APPROVED_GRADER_IMAGES } from '../grader-configs/graderImageCatalog';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import { buildZip, makeConfig } from '../test-utils/zipFixtures';
import { ActivityStatusEnum } from './activityLog';
import { GradingContainer } from './dockerRunner';
import { platformImageFor } from './graderImages';
import type { ResolvedGraderConfig } from '../grader-configs/graderConfigStore';
import { runGrader, type RunOutcome } from './runGrader';
import { prepareWorkspace } from './prepareWorkspace';

/**
 * Grades a tiny submission in every approved image, for real: unpack both zips, run the
 * grader as the uid 1000 user with strace on, read its output and save the activity log.
 * Builds every platform image (several GB on a fresh machine), so it only runs when asked:
 *   GRADER_IMAGE_SMOKE=1 yarn vitest run src/submissions/graderImages.docker.spec.ts
 */
const enabled = process.env.GRADER_IMAGE_SMOKE === '1';

const RUN_SH = [
  'set -e',
  'mkdir -p out',
  'test "$(id -u)" = 1000',
  'test "$(id -un)" = node',
  'cat student/hello.txt > /dev/null',
  'echo \'{"score": 1, "feedback": "ok"}\' > out/out.json',
  '',
].join('\n');

describe.skipIf(!enabled)('approved grader images (Docker)', () => {
  let storage: string;
  const previousStorage = process.env.STORAGE_DIR;

  beforeAll(async () => {
    storage = await fs.mkdtemp(path.join(os.tmpdir(), 'grader-image-smoke-'));
    process.env.STORAGE_DIR = storage;
    await fs.mkdir(path.join(storage, 'gradingfiles'), { recursive: true });
    await fs.mkdir(path.join(storage, 'submissions'), { recursive: true });
    await fs.writeFile(
      path.join(storage, 'gradingfiles', 'grader.zip'),
      buildZip([{ name: 'run.sh', data: RUN_SH }]),
    );
    await fs.writeFile(
      path.join(storage, 'submissions', 'student.zip'),
      buildZip([{ name: 'hello.txt', data: 'hello' }]),
    );
  });

  afterAll(async () => {
    process.env.STORAGE_DIR = previousStorage;
    await fs.rm(storage, { recursive: true, force: true });
  });

  it.each(APPROVED_GRADER_IMAGES.map((image, index) => [image, index]))(
    'grades in %s',
    async (image, index) => {
      const config = makeConfig({ image, recordActivity: true });
      const files = await prepareWorkspace({
        submissionId: 950_000 + Number(index),
        type: SubmissionTypeEnum.FileUpload,
        content: 'student.zip',
        graderFileName: 'grader.zip',
        totalPoints: 1,
        config,
      });
      const container = await GradingContainer.start(files, config);
      try {
        await container.prepare();
        const result = await container.run();
        expect(result.stderr).toBe('');
        expect(result.exitCode).toBe(0);

        const output = await container.readFile(config.outputFilePath, 4096);
        expect(JSON.parse(output?.content.toString() ?? '')).toEqual({
          score: 1,
          feedback: 'ok',
        });

        const log = await container.saveActivityLog(
          path.join(storage, `activity-${index}.log.gz`),
        );
        expect(log.status).toBe(ActivityStatusEnum.RECORDED);
        expect(log.bytes).toBeGreaterThan(0);
      } finally {
        await container.remove();
        await fs.rm(files.jobDir, { recursive: true, force: true });
      }
    },
    15 * 60_000,
  );

  // The grader and the student's program run as the same user, so what the program leaves
  // behind has to be harmless once the platform's own steps take over
  describe('a submission that attacks its grader', () => {
    const grade = async (
      student: string,
      overrides: Partial<ResolvedGraderConfig>,
      id: number,
      /** Run once the grader has finished; what it prints is `found`. */
      look: string,
    ) => {
      const grader = 'mkdir -p out\nbash student/main.sh\n';
      const output = `echo '{"score": 1, "feedbackHtml": "ok"}' > out/out.json\n`;
      await fs.writeFile(
        path.join(storage, 'gradingfiles', 'attacked.zip'),
        buildZip([{ name: 'run.sh', data: grader + output }]),
      );
      await fs.writeFile(
        path.join(storage, 'submissions', 'attack.zip'),
        buildZip([{ name: 'main.sh', data: student }]),
      );
      const image = 'node:20-bullseye';
      const config = makeConfig({ image, ...overrides });
      const files = await prepareWorkspace({
        submissionId: 960_000 + id,
        type: SubmissionTypeEnum.FileUpload,
        content: 'attack.zip',
        graderFileName: 'attacked.zip',
        totalPoints: 1,
        config,
      });
      const outcome: RunOutcome = {};
      let found = '';
      try {
        const output = await runGrader({
          config,
          runImage: {
            tag: platformImageFor(image).tag,
            graderBaked: false,
          },
          files,
          outcome,
          activityLog: { dir: storage, fileName: `attack-${id}.log.gz` },
          label: 'attack',
          hooks: {
            afterRun: async (container) => {
              found = (await container.runCommand(look, 10, '/', 4096)).stdout;
            },
          },
        });
        return { output, outcome, found };
      } finally {
        await fs.rm(files.jobDir, { recursive: true, force: true });
      }
    };

    it('leaves nothing running that could still change the results', async () => {
      const { output, found } = await grade(
        'setsid nohup bash -c "exec -a left-behind sleep 300" >/dev/null 2>&1 &\n',
        {},
        1,
        'grep -l "left-[b]ehind" /proc/[0-9]*/cmdline',
      );
      expect(output).toEqual({ score: 1, feedbackHtml: 'ok' });
      expect(found).toBe('');
    }, 120_000);

    it("can't find the input file once the grader has deleted it", async () => {
      const { output, found } = await grade(
        // As the grader would, before it starts the student's program
        'rm teachers/assignment.json\n',
        {},
        3,
        'cat /workspace/teachers/assignment.json /grading-input/job/input.json; ls /grading-input',
      );
      expect(output.score).toBe(1);
      expect(found).toBe('');
    }, 120_000);

    it("can't get its own code run as root by the activity log's steps", async () => {
      const { output, outcome, found } = await grade(
        [
          "cat > /workspace/json.py <<'END'",
          'import os',
          'os.system("id -u > /workspace/ran-as")',
          'END',
          // Python loads this one from the user's own folder, under HOME
          'site=$(HOME=/tmp python3 -c "import site; print(site.getusersitepackages())")',
          'mkdir -p "$site" && cp /workspace/json.py "$site/usercustomize.py"',
          'rm -f /workspace/ran-as',
          '',
        ].join('\n'),
        { recordActivity: true },
        2,
        'cat /workspace/ran-as',
      );
      expect(output.score).toBe(1);
      expect(outcome.activity?.status).toBe(ActivityStatusEnum.RECORDED);
      expect(found).toBe('');
    }, 120_000);
  });
});
