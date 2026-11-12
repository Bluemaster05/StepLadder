/**
 * Runs every seed submission through real grading in Docker and saves what happened to
 * seed-data/recorded/, which the database seeder replays. Re-run it after changing a
 * grader or submission in seed-data/. Does not touch the database.
 *
 *   yarn seed:record              record everything
 *   yarn seed:record http-api     only recordings whose key contains "http-api"
 *
 * Grades with the same gradeRun as GradingWorker, so the seed shows what a live run would.
 */
import 'dotenv/config';
import { promises as fs } from 'fs';
import * as os from 'os';
import path from 'path';
import {
  BUILT_IN_GRADER_CONFIG,
  DEFAULT_PLATFORM_LIMITS,
} from '../grader-configs/graderConfigDefaults';
import type { ResolvedGraderConfig } from '../grader-configs/graderConfigStore';
import {
  getJobDir,
  gradeRun,
  GradingError,
  type StudentAnswer,
} from '@stepladder/grading-core';
import {
  buildCaseUpload,
  buildGraderZip,
  fixtureHash,
  GRADERS,
  RECORDED_ACTIVITY_DIR,
  RECORDED_RESULTS_FILE,
  RECORDINGS,
  recordingKey,
  SEED_GRADER_CONFIGS,
  type GraderId,
  type RecordedResults,
  type RecordedRun,
} from '../seeders/support/fixtures';

// Graders score out of this; the seeder rescales to each step's points
const RECORD_POINTS = 100;

function configFor(grader: GraderId): ResolvedGraderConfig {
  const key = GRADERS[grader].config;
  const base =
    key === 'default' ? BUILT_IN_GRADER_CONFIG : SEED_GRADER_CONFIGS[key];
  return {
    ...base,
    configId: null,
    isSystemDefault: key === 'default',
    timeoutSeconds: Math.min(
      base.timeoutSeconds,
      DEFAULT_PLATFORM_LIMITS.maxGraderTimeoutSeconds,
    ),
    memoryMb: Math.min(
      base.memoryMb,
      DEFAULT_PLATFORM_LIMITS.maxGraderMemoryMb,
    ),
    requestedTimeoutSeconds: base.timeoutSeconds,
    requestedMemoryMb: base.memoryMb,
    recordFileOpens: base.recordActivity && base.recordFileOpens,
  };
}

function slug(key: string): string {
  return key.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '');
}

async function record(
  index: number,
  grader: GraderId,
  caseId: (typeof RECORDINGS)[number]['case'],
  storageRoot: string,
): Promise<RecordedRun> {
  const key = recordingKey(grader, caseId);
  const config = configFor(grader);
  const upload = await buildCaseUpload(caseId);

  const graderZip = path.join(storageRoot, `record-${slug(grader)}.zip`);
  await fs.writeFile(graderZip, await buildGraderZip(grader));
  let answer: StudentAnswer;
  if ('zip' in upload) {
    const zipPath = path.join(storageRoot, `record-${slug(caseId)}.zip`);
    await fs.writeFile(zipPath, upload.zip);
    answer = { kind: 'zip', zipPath };
  } else {
    answer = { kind: 'text', text: upload.text };
  }

  const started = Date.now();
  const graded = await gradeRun({
    config,
    graderZip,
    answer,
    totalPoints: RECORD_POINTS,
    // Job folders are named after this; keep clear of real submission ids
    jobDir: getJobDir(900_000 + index),
    activityLogPath: path.join(RECORDED_ACTIVITY_DIR, `${slug(key)}.log.gz`),
    label: key,
  });
  const outcome = graded.outcome;
  const run: RecordedRun = {
    grader,
    case: caseId,
    fixtureHash: await fixtureHash(grader, caseId),
    durationMs: Date.now() - started,
    phase: outcome.phase ?? null,
    errorReason: null,
    errorDetail: null,
    exitCode: outcome.exitCode ?? null,
    timedOut: outcome.timedOut ?? false,
    stdout: outcome.stdout ?? null,
    stderr: outcome.stderr ?? null,
    stdoutTruncated: outcome.stdoutTruncated ?? false,
    stderrTruncated: outcome.stderrTruncated ?? false,
    report: outcome.report ?? null,
    reportTruncated: outcome.reportTruncated ?? false,
    rawOutput: outcome.rawOutput ?? null,
    result: null,
    activity: outcome.activity
      ? {
          status: outcome.activity.status,
          fileName: outcome.activity.fileName ?? null,
          bytes: outcome.activity.bytes ?? null,
          summary: outcome.activity.summary ?? null,
        }
      : null,
  };

  if (!graded.ok) {
    if (!(graded.error instanceof GradingError)) {
      // A problem with this script or Docker, not a grading result worth seeding
      console.error(`  unexpected error for ${key}:`, graded.error);
    }
    run.errorReason = graded.reason;
    run.errorDetail = graded.detail;
    return run;
  }

  // The seed graders also report what the score is out of, for rescaling
  const breakdown = breakdownOf(outcome.rawOutput);
  if (!breakdown) {
    throw new Error(
      `${key}: seed graders must write breakdown: { earned, possible } to out.json`,
    );
  }
  run.result = { ...breakdown, feedbackHtml: graded.rawFeedbackHtml };
  return run;
}

/** The { earned, possible } a seed grader writes next to its score. */
function breakdownOf(
  rawOutput: string | null | undefined,
): { earned: number; possible: number } | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawOutput ?? '');
  } catch {
    return null;
  }
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !('breakdown' in parsed) ||
    typeof parsed.breakdown !== 'object' ||
    parsed.breakdown === null
  ) {
    return null;
  }
  const { breakdown } = parsed;
  if (
    !('earned' in breakdown) ||
    !('possible' in breakdown) ||
    typeof breakdown.earned !== 'number' ||
    typeof breakdown.possible !== 'number'
  ) {
    return null;
  }
  return { earned: breakdown.earned, possible: breakdown.possible };
}

async function main() {
  const filter = process.argv[2];
  const storageRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'seed-record-'));
  await fs.mkdir(RECORDED_ACTIVITY_DIR, { recursive: true });

  let results: RecordedResults = {};
  if (filter) {
    results = JSON.parse(
      await fs.readFile(RECORDED_RESULTS_FILE, 'utf8').catch(() => '{}'),
    ) as RecordedResults;
  }

  const selected = RECORDINGS.map((r, index) => ({ ...r, index })).filter(
    (r) => !filter || recordingKey(r.grader, r.case).includes(filter),
  );
  console.log(`Recording ${selected.length} grading run(s) in Docker...`);
  for (const r of selected) {
    const key = recordingKey(r.grader, r.case);
    process.stdout.write(`- ${key} ... `);
    const run = await record(r.index, r.grader, r.case, storageRoot);
    results[key] = run;
    console.log(
      run.result
        ? `${run.result.earned}/${run.result.possible} (${run.durationMs} ms)`
        : `ERROR [${run.phase}] ${run.errorReason}`,
    );
  }

  // Keep the file in RECORDINGS order so diffs stay readable
  const ordered: RecordedResults = {};
  for (const r of RECORDINGS) {
    const key = recordingKey(r.grader, r.case);
    if (results[key]) ordered[key] = results[key];
  }
  await fs.writeFile(
    RECORDED_RESULTS_FILE,
    `${JSON.stringify(ordered, null, 2)}\n`,
  );
  await fs.rm(storageRoot, { recursive: true, force: true });
  console.log(`Saved ${RECORDED_RESULTS_FILE}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
