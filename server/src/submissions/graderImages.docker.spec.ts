import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { APPROVED_GRADER_IMAGES } from '../grader-configs/graderImageCatalog';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
import { buildZip, makeConfig } from '../test-utils/zipFixtures';
import { ActivityStatusEnum } from './activityLog';
import { GradingContainer } from './dockerRunner';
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
});
