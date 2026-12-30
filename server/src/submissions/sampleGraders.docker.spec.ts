import { createHash } from 'crypto';
import { promises as fs, readFileSync } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ResolvedGraderConfig } from '../grader-configs/graderConfigStore';
import { planImages } from '../grader-images/graderImageRecipes';
import {
  buildCaseUpload,
  buildGraderZip,
  GRADERS,
  SEED_GRADER_CONFIGS,
} from '../seeders/support/fixtures';
import { COMPILE_SETTINGS } from '../seeders/LoadTestSeeder';
import { zipDirectory } from '../seeders/support/zip';
import { buildLayer } from '../test-utils/dockerPairs';
import { makeConfig } from '../test-utils/zipFixtures';
import { getDocker } from './dockerRunner';
import {
  ensurePlatformImage,
  isApprovedGraderImage,
  platformImageFor,
} from './graderImages';
import { prepareJobFiles } from './prepareWorkspace';
import { runGrader, type RunOutcome } from './runGrader';

/**
 * Builds and runs the graders people copy from, TestProjects/, the seed grader that needs a
 * setup image and a load test's, with the submission in a container of its own. Setup commands download things,
 * so like gradingPair.docker.spec.ts it only runs when asked:
 *   GRADER_IMAGE_SMOKE=1 yarn vitest run src/submissions/sampleGraders.docker.spec.ts
 */
const enabled = process.env.GRADER_IMAGE_SMOKE === '1';
const PROJECTS_DIR = path.resolve('..', 'TestProjects');
const POINTS = 10;

interface Sample {
  config: ResolvedGraderConfig;
  buildCommand: string | null;
  graderZip: () => Promise<Buffer>;
  /** Each submission, and the score it should get. */
  submissions: Record<string, [zip: () => Promise<Buffer>, score: number]>;
}

function testProject(name: string): Sample {
  const dir = path.join(PROJECTS_DIR, name);
  const { config } = JSON.parse(
    readFileSync(path.join(dir, 'grader-config.json'), 'utf8'),
  ) as { config: Partial<ResolvedGraderConfig> & { notes: string } };
  const student = (id: string) => () =>
    zipDirectory(path.join(dir, 'students', id));
  return {
    config: makeConfig(config),
    // Teachers copy it from the notes too
    buildCommand: /^- Build command: (.+)$/m.exec(config.notes)?.[1] ?? null,
    graderZip: () => zipDirectory(path.join(dir, 'teacher')),
    submissions: {
      'full-pass': [student('full-pass'), 10],
      'half-pass': [student('half-pass'), 5],
      fail: [student('fail'), 0],
    },
  };
}

function pytestSeed(): Sample {
  const upload = (id: 'ds-stack/perfect' | 'ds-stack/partial') => async () => {
    const made = await buildCaseUpload(id);
    if (!('zip' in made)) throw new Error(`${id} isn't a zip`);
    return made.zip;
  };
  return {
    config: makeConfig(SEED_GRADER_CONFIGS.pythonSetup),
    buildCommand: GRADERS['ds-stack-pytest'].buildCommand ?? null,
    graderZip: () => buildGraderZip('ds-stack-pytest'),
    submissions: {
      perfect: [upload('ds-stack/perfect'), 10],
      partial: [upload('ds-stack/partial'), 5],
    },
  };
}

/** The load tests' C grader, which compiles in the submission's container. */
function loadTestCompile(): Sample {
  const dir = path.resolve('..', 'loadtest');
  const wrong = path.join(dir, 'graders', 'compile');
  return {
    config: makeConfig(COMPILE_SETTINGS),
    buildCommand: null,
    graderZip: () => zipDirectory(path.join(dir, 'graders', 'compile')),
    submissions: {
      correct: [
        () => zipDirectory(path.join(dir, 'submissions', 'compile')),
        10,
      ],
      // Has no main.c
      'missing file': [() => zipDirectory(wrong), 0],
    },
  };
}

describe.skipIf(!enabled)(
  'the sample graders (Docker)',
  { timeout: 10 * 60_000 },
  () => {
    let root: string;
    let made = 0;

    beforeAll(async () => {
      root = await fs.mkdtemp(path.join(os.tmpdir(), 'sample-graders-'));
    });

    afterAll(async () => {
      await fs.rm(root, { recursive: true, force: true });
    });

    async function build({ config, buildCommand, graderZip }: Sample) {
      const zip = await graderZip();
      const zipFile = path.join(root, `grader-${++made}.zip`);
      await fs.writeFile(zipFile, zip);
      const plan = planImages(
        { ...config, buildCommand },
        createHash('sha256').update(zip).digest('hex'),
      );
      if (!isApprovedGraderImage(config.image)) throw new Error(config.image);
      await ensurePlatformImage(getDocker(), platformImageFor(config.image));
      if (plan.setup) await buildLayer(plan.setup);
      if (plan.grader) await buildLayer(plan.grader, zip);
      const studentTag = plan.setup?.tag ?? plan.platformTag;
      return {
        zipFile,
        studentImage: { tag: studentTag, graderBaked: false },
        runImage: {
          tag: plan.grader?.tag ?? studentTag,
          graderBaked: plan.grader !== null,
        },
        remove: async () => {
          // Grader images hold the grader, so they aren't worth keeping; setup images are
          if (plan.grader) {
            await getDocker().getImage(plan.grader.tag).remove();
          }
        },
      };
    }

    const SAMPLES: [string, () => Sample][] = [
      ['Python', () => testProject('python')],
      ['TypeScript', () => testProject('typescript')],
      ['Go', () => testProject('go')],
      ['web-service', () => testProject('web-service')],
      ['seed pytest', pytestSeed],
      ['load test C', loadTestCompile],
    ];

    it.each(SAMPLES)(
      'scores each submission as the %s sample says',
      async (_name, load) => {
        const sample = load();
        const { zipFile, studentImage, runImage, remove } = await build(sample);
        try {
          for (const [id, [zip, score]] of Object.entries(sample.submissions)) {
            const jobDir = path.join(root, `job-${++made}`);
            const hostPath = `${jobDir}.zip`;
            await fs.writeFile(hostPath, await zip());
            const outcome: RunOutcome = {};
            const files = await prepareJobFiles({
              jobDir,
              graderZip: zipFile,
              answer: { kind: 'zip', hostPath },
              totalPoints: POINTS,
              config: sample.config,
              isolated: true,
            });
            const output = await runGrader({
              config: sample.config,
              runImage,
              studentImage,
              files,
              outcome,
              label: id,
            }).catch((err: unknown) => {
              throw new Error(`${id}: ${String(err)}\n${outcome.stderr}`);
            });
            expect(
              { id, score: output.score },
              `${output.feedbackHtml}\n${outcome.stderr}`,
            ).toEqual({ id, score });
          }
        } finally {
          await remove();
        }
      },
    );
  },
);
