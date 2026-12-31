import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { NetworkAccessEnum } from '../../grader-configs/enums/networkAccess.enum';
import { StudentNetworkEnum } from '../../grader-configs/enums/studentNetwork.enum';
import {
  APPROVED_GRADER_IMAGES,
  BUILT_IN_GRADER_CONFIG,
  DEFAULT_ISOLATION_SETTINGS,
} from '../../grader-configs/graderConfigDefaults';
import { GradingRunPhaseEnum } from '../../grading-runs/enums/gradingRunPhase.enum';
import type { ActivitySummary } from '../../submissions/activityLog';
import { ActivityStatusEnum } from '../../submissions/activityLog';
import { getStorageRoot } from '../../common/functions/storagePaths';
import { zipDirectory } from './zip';

/**
 * The graders and student submissions the seed uses. Their source lives in seed-data/
 * (run from the server folder, like the rest of the app's paths); this file says what
 * each one is and builds the zips. See docs/SeedData.md.
 */
export const SEED_DATA_DIR = path.resolve('seed-data');
export const RECORDED_RESULTS_FILE = path.join(
  SEED_DATA_DIR,
  'recorded',
  'results.json',
);
export const RECORDED_ACTIVITY_DIR = path.join(
  SEED_DATA_DIR,
  'recorded',
  'activity',
);

// --- Grader configs -------------------------------------------------------------

export type SeedConfigKey = 'default' | 'webApi' | 'python' | 'pythonSetup';

/** Teacher-owned grader configs, besides the app default. */
export const SEED_GRADER_CONFIGS = {
  webApi: {
    name: 'Web API grader (20s, activity log)',
    description:
      'Starts the student server on localhost. Short timeout so hung servers fail fast; records an activity log of every run.',
    image: APPROVED_GRADER_IMAGES[0],
    networkAccess: NetworkAccessEnum.NONE,
    timeoutSeconds: 20,
    memoryMb: 256,
    inputFilePath: BUILT_IN_GRADER_CONFIG.inputFilePath,
    outputFilePath: BUILT_IN_GRADER_CONFIG.outputFilePath,
    reportFilePath: null,
    studentDir: BUILT_IN_GRADER_CONFIG.studentDir,
    graderDir: BUILT_IN_GRADER_CONFIG.graderDir,
    textAnswerFileName: BUILT_IN_GRADER_CONFIG.textAnswerFileName,
    command: BUILT_IN_GRADER_CONFIG.command,
    workingDir: '.',
    unwrapSingleFolder: true,
    recordActivity: true,
    recordFileOpens: false,
    ...DEFAULT_ISOLATION_SETTINGS,
    // The grader calls the student's server on localhost
    studentNetwork: StudentNetworkEnum.GRADER,
  },
  python: {
    name: 'Python grader (report)',
    description:
      'Runs grader/grade.py with python3, and the grader writes a plain-text report for staff.',
    image: APPROVED_GRADER_IMAGES[0],
    networkAccess: NetworkAccessEnum.NONE,
    timeoutSeconds: 60,
    memoryMb: 256,
    inputFilePath: 'grader/input.json',
    outputFilePath: 'results/out.json',
    reportFilePath: 'results/report.txt',
    studentDir: 'submission',
    graderDir: 'grader',
    textAnswerFileName: 'answer.txt',
    command: 'python3 grader/grade.py grader/input.json',
    workingDir: '.',
    unwrapSingleFolder: true,
    recordActivity: false,
    recordFileOpens: false,
    ...DEFAULT_ISOLATION_SETTINGS,
  },
  // Built once into an image: pytest isn't in the base image
  pythonSetup: {
    name: 'Python + pytest (setup image)',
    description:
      'Installs pytest once with a setup command, so runs use it without internet. Pairs with the ds-stack-pytest grader zip (yarn seed:zips) and the build command in GRADERS.',
    image: APPROVED_GRADER_IMAGES[0],
    networkAccess: NetworkAccessEnum.NONE,
    timeoutSeconds: 60,
    memoryMb: 256,
    inputFilePath: 'grader/input.json',
    outputFilePath: 'results/out.json',
    reportFilePath: null,
    studentDir: 'submission',
    graderDir: 'grader',
    textAnswerFileName: 'answer.txt',
    // pip rather than apt: Debian bullseye's archives (the base image) are being retired
    setupCommand: [
      'curl -fsSL https://bootstrap.pypa.io/pip/3.9/get-pip.py -o /tmp/get-pip.py',
      'python3 /tmp/get-pip.py --no-cache-dir',
      'python3 -m pip install --no-cache-dir pytest==8.3.3',
      'rm /tmp/get-pip.py',
    ].join('\n'),
    command: 'python3 grader/grade.py grader/input.json',
    workingDir: '.',
    unwrapSingleFolder: true,
    recordActivity: false,
    recordFileOpens: false,
    ...DEFAULT_ISOLATION_SETTINGS,
  },
} as const;

// --- Graders --------------------------------------------------------------------

export type GraderId =
  | 'js-warmup'
  | 'http-api'
  | 'text-answer'
  | 'py-basics'
  | 'ds-stack'
  | 'ds-stack-broken'
  | 'output-broken'
  | 'ds-stack-pytest';

export interface GraderFixture {
  description: string;
  config: SeedConfigKey;
  /** The step's build command, for graders that need one. */
  buildCommand?: string;
  /**
   * Written for a submission in a container of its own (it uses the `submission` import).
   * The others show steps that still need converting.
   */
  isolated?: boolean;
}

export const GRADERS: Record<GraderId, GraderFixture> = {
  'js-warmup': {
    description: 'Node: five functions in index.js, one test each',
    config: 'default',
    isolated: true,
  },
  'http-api': {
    description:
      'Node: app.js handler served on localhost, weighted endpoint tests',
    config: 'webApi',
    isolated: true,
  },
  'text-answer': {
    description: 'Node: plain-text answer, full or no credit',
    config: 'default',
    isolated: true,
  },
  'py-basics': {
    description:
      'Python: weighted tests on solution.py plus extra credit (can score above the step points)',
    config: 'python',
    isolated: true,
  },
  'ds-stack': {
    description: 'Python: Stack class tests (the fixed grader)',
    config: 'python',
    isolated: true,
  },
  'ds-stack-broken': {
    description: 'Python: the stack grader with a typo, so every run exits 1',
    config: 'python',
    isolated: true,
  },
  'output-broken': {
    description:
      'Node: writes plain text instead of JSON, so every run fails reading output',
    config: 'default',
  },
  // Not on a seeded step (no recordings): upload it by hand to try setup images
  'ds-stack-pytest': {
    description:
      'Python: the stack tests run with pytest, which its config installs in a setup image',
    config: 'pythonSetup',
    buildCommand: 'python3 -m py_compile grade.py tests/test_stack.py',
    isolated: true,
  },
};

export async function buildGraderZip(id: GraderId): Promise<Buffer> {
  return zipDirectory(path.join(SEED_DATA_DIR, 'graders', id));
}

// --- Student submissions -------------------------------------------------------

export type CaseSource =
  | { kind: 'zip'; dir: string }
  // A file uploaded as-is (e.g. not really a zip)
  | { kind: 'raw'; file: string }
  | { kind: 'text'; text: string };

export interface CaseFixture {
  description: string;
  source: CaseSource;
}

function zipCase(dir: string, description: string): CaseFixture {
  return { description, source: { kind: 'zip', dir } };
}

export const CASES = {
  'js-warmup/perfect': zipCase(
    'js-warmup/perfect',
    'All five functions correct',
  ),
  'js-warmup/partial': zipCase(
    'js-warmup/partial',
    'isPalindrome ignores case, countVowels missing (3/5)',
  ),
  'js-warmup/mostly-wrong': zipCase(
    'js-warmup/mostly-wrong',
    'Only add() works (1/5)',
  ),
  'js-warmup/syntax-error': zipCase(
    'js-warmup/syntax-error',
    'Missing brace: index.js will not load (0)',
  ),
  'js-warmup/missing-file': zipCase(
    'js-warmup/missing-file',
    'Code is in main.js instead of index.js (0)',
  ),
  'js-warmup/nested-folder': zipCase(
    'js-warmup/nested-folder',
    'Correct code zipped inside a warmup/ folder; the grader unwraps it',
  ),
  'js-warmup/corrupt': {
    description: 'A text file renamed to .zip: grading fails while unpacking',
    source: { kind: 'raw', file: 'js-warmup/corrupt/not-a-zip.txt' },
  },
  'http-api/perfect': zipCase('http-api/perfect', 'All endpoints correct'),
  'http-api/partial': zipCase(
    'http-api/partial',
    'Read endpoints only, no POST (5/10)',
  ),
  'http-api/crash-on-load': zipCase(
    'http-api/crash-on-load',
    'Uses express, which is not installed (0)',
  ),
  'http-api/infinite-loop': zipCase(
    'http-api/infinite-loop',
    'Spins forever on load: grading times out',
  ),
  'text-answer/correct': {
    description: 'Answers "404"',
    source: { kind: 'text', text: '404' },
  },
  'text-answer/verbose': {
    description: 'Answers with a sentence containing 404',
    source: {
      kind: 'text',
      text: '404 Not Found. The server has nothing at that URL.',
    },
  },
  'text-answer/wrong': {
    description: 'Answers "403"',
    source: { kind: 'text', text: '403 Forbidden' },
  },
  'py-basics/extra-credit': zipCase(
    'py-basics/extra-credit',
    'Everything plus extra credit: reports 110%, capped at the step points',
  ),
  'py-basics/perfect': zipCase(
    'py-basics/perfect',
    'All required tests (10/10)',
  ),
  'py-basics/partial': zipCase(
    'py-basics/partial',
    'word_count and second_largest wrong (3/10)',
  ),
  'py-basics/syntax-error': zipCase(
    'py-basics/syntax-error',
    'Missing colon: solution.py will not import (0)',
  ),
  'py-basics/runtime-error': zipCase(
    'py-basics/runtime-error',
    'word_count raises KeyError (7/10)',
  ),
  'ds-stack/perfect': zipCase('ds-stack/perfect', 'Correct Stack class (4/4)'),
  'ds-stack/partial': zipCase(
    'ds-stack/partial',
    'Pushes to the front; pop on empty returns None (2/4)',
  ),
  'ds-stack/missing-class': zipCase(
    'ds-stack/missing-class',
    'Functions instead of a Stack class (0)',
  ),
  // Not autograded: projects and write-ups a TA checks off or a teacher grades by hand
  'manual/project-site': zipCase(
    'manual/project-site',
    'Small static site for a check-off',
  ),
  'manual/design-doc': zipCase(
    'manual/design-doc',
    'Design document and diagram for a check-off',
  ),
} satisfies Record<string, CaseFixture>;

export type CaseId = keyof typeof CASES;

/** The bytes a student uploads (or the text they type) for a case. */
export async function buildCaseUpload(
  id: CaseId,
): Promise<{ zip: Buffer } | { text: string }> {
  const source: CaseSource = CASES[id].source;
  const base = path.join(SEED_DATA_DIR, 'submissions');
  switch (source.kind) {
    case 'zip':
      return { zip: await zipDirectory(path.join(base, source.dir)) };
    case 'raw':
      return { zip: await fs.readFile(path.join(base, source.file)) };
    case 'text':
      return { text: source.text };
  }
}

// --- Recorded results ------------------------------------------------------------

/**
 * Every (grader, case) pair the seed shows a result for. `yarn seed:record` runs each
 * through real grading in Docker and saves what happened to recorded/results.json;
 * the seeder replays those results so it needs no worker or Docker.
 */
export const RECORDINGS: { grader: GraderId; case: CaseId }[] = [
  ...(
    [
      'js-warmup/perfect',
      'js-warmup/partial',
      'js-warmup/mostly-wrong',
      'js-warmup/syntax-error',
      'js-warmup/missing-file',
      'js-warmup/nested-folder',
      'js-warmup/corrupt',
    ] as const
  ).map((c) => ({ grader: 'js-warmup' as const, case: c })),
  ...(
    [
      'http-api/perfect',
      'http-api/partial',
      'http-api/crash-on-load',
      'http-api/infinite-loop',
    ] as const
  ).map((c) => ({ grader: 'http-api' as const, case: c })),
  ...(
    ['text-answer/correct', 'text-answer/verbose', 'text-answer/wrong'] as const
  ).map((c) => ({ grader: 'text-answer' as const, case: c })),
  ...(
    [
      'py-basics/extra-credit',
      'py-basics/perfect',
      'py-basics/partial',
      'py-basics/syntax-error',
      'py-basics/runtime-error',
    ] as const
  ).map((c) => ({ grader: 'py-basics' as const, case: c })),
  ...(
    ['ds-stack/perfect', 'ds-stack/partial', 'ds-stack/missing-class'] as const
  ).map((c) => ({ grader: 'ds-stack' as const, case: c })),
  ...(['ds-stack/perfect', 'ds-stack/partial'] as const).map((c) => ({
    grader: 'ds-stack-broken' as const,
    case: c,
  })),
  ...(['js-warmup/perfect', 'js-warmup/partial'] as const).map((c) => ({
    grader: 'output-broken' as const,
    case: c,
  })),
];

export function recordingKey(grader: GraderId, caseId: CaseId): string {
  return `${grader} :: ${caseId}`;
}

/** What one real grading run did. Scores are stored as earned/possible, not points. */
export interface RecordedRun {
  grader: GraderId;
  case: CaseId;
  /** Hash of the grader zip and upload it was recorded with; see fixtureHash. */
  fixtureHash: string;
  durationMs: number;
  /** Set when the run failed. */
  phase: GradingRunPhaseEnum | null;
  errorReason: string | null;
  errorDetail: string | null;
  exitCode: number | null;
  timedOut: boolean;
  stdout: string | null;
  stderr: string | null;
  stdoutTruncated: boolean;
  stderrTruncated: boolean;
  report: string | null;
  reportTruncated: boolean;
  /** out.json as the grader wrote it (its score is for 100 points). */
  rawOutput: string | null;
  /** Set when the run produced a grade. */
  result: { earned: number; possible: number; feedbackHtml: string } | null;
  activity: {
    status: ActivityStatusEnum;
    /** File in recorded/activity/, copied into storage for each seeded run. */
    fileName: string | null;
    bytes: number | null;
    summary: ActivitySummary | null;
  } | null;
}

export type RecordedResults = Record<string, RecordedRun>;

export async function loadRecordedResults(): Promise<RecordedResults> {
  let raw: string;
  try {
    raw = await fs.readFile(RECORDED_RESULTS_FILE, 'utf8');
  } catch {
    throw new Error(
      `${RECORDED_RESULTS_FILE} is missing. Run "yarn seed:record" (needs Docker) to create it.`,
    );
  }
  return JSON.parse(raw) as RecordedResults;
}

/**
 * Changes whenever the grader or the student upload changes, so a test can tell when
 * recorded/results.json needs re-recording.
 */
export async function fixtureHash(
  grader: GraderId,
  caseId: CaseId,
): Promise<string> {
  const upload = await buildCaseUpload(caseId);
  return createHash('sha256')
    .update(await buildGraderZip(grader))
    .update('zip' in upload ? upload.zip : upload.text)
    .digest('hex')
    .slice(0, 16);
}

/** The score the grader writes for a step worth `points` (before the app caps it). */
export function scoreFor(run: RecordedRun, points: number): number | null {
  if (!run.result) return null;
  return Math.round((points * run.result.earned) / run.result.possible);
}

/** out.json as the grader would have written it for a step worth `points`. */
export function rawOutputFor(run: RecordedRun, points: number): string | null {
  if (!run.rawOutput || !run.result) return run.rawOutput;
  try {
    const parsed = JSON.parse(run.rawOutput) as Record<string, unknown>;
    return JSON.stringify({ ...parsed, score: scoreFor(run, points) }, null, 2);
  } catch {
    return run.rawOutput;
  }
}

// --- Zips for manual testing -------------------------------------------------------

/**
 * Writes every grader and student upload to `dir` (storage/seed-zips by default), so they
 * can be uploaded by hand: a grader on a step, a submission as a student.
 */
export async function exportSeedZips(
  dir = path.join(getStorageRoot(), 'seed-zips'),
): Promise<string> {
  await fs.rm(dir, { recursive: true, force: true });
  for (const id of Object.keys(GRADERS) as GraderId[]) {
    await fs.mkdir(path.join(dir, 'graders'), { recursive: true });
    await fs.writeFile(
      path.join(dir, 'graders', `${id}.zip`),
      await buildGraderZip(id),
    );
  }
  for (const id of Object.keys(CASES) as CaseId[]) {
    const upload = await buildCaseUpload(id);
    const target = path.join(dir, 'submissions', id);
    await fs.mkdir(path.dirname(target), { recursive: true });
    if ('zip' in upload) {
      await fs.writeFile(`${target}.zip`, upload.zip);
    } else {
      await fs.writeFile(`${target}.txt`, upload.text);
    }
  }
  return dir;
}
