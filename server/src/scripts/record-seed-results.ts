/**
 * Runs every seed submission through real grading in Docker and saves what happened to
 * seed-data/recorded/, which the database seeder replays. Re-run it after changing a
 * grader or submission in seed-data/. Does not touch the database.
 *
 *   yarn seed:record              record everything
 *   yarn seed:record http-api     only recordings whose key contains "http-api"
 *
 * Mirrors GradingWorker's steps (prepare, run, read the report, activity log and
 * out.json) and its error messages, so the seed shows what a live run would.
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
import { GradingRunPhaseEnum } from '../grading-runs/enums/gradingRunPhase.enum';
import {
  ActivityStatusEnum,
  diffSnapshots,
  parseActivityLogFile,
  type WorkspaceSnapshot,
} from '../submissions/activityLog';
import { cleanupWorkspace } from '../submissions/cleanupWorkspace';
import { getDocker, GradingContainer } from '../submissions/dockerRunner';
import {
  ensurePlatformImage,
  isApprovedGraderImage,
  platformImageFor,
} from '../submissions/graderImages';
import { GradingPair } from '../submissions/gradingPair';
import { closeBuildLock } from '../submissions/imageBuildLock';
import {
  GradingError,
  toGradingErrorReason,
} from '../submissions/gradingError';
import {
  type JobFiles,
  prepareWorkspace,
} from '../submissions/prepareWorkspace';
import { SubmissionTypeEnum } from '../submission-type/enums/SubmissionType.enum';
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
// Same caps as GradingWorker
const MAX_RAW_OUTPUT_CHARS = 64 * 1024;
const MAX_REPORT_BYTES = 256 * 1024;
const MAX_OUTPUT_BYTES = 2 * 1024 * 1024;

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

function platformImageOf(config: ResolvedGraderConfig) {
  if (!isApprovedGraderImage(config.image)) {
    throw new Error(`${config.image} isn't an approved image`);
  }
  return platformImageFor(config.image);
}

function slug(key: string): string {
  return key.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '');
}

function detailOf(err: unknown): string {
  if (err instanceof GradingError) {
    const cause: unknown = err.cause;
    if (cause instanceof Error) {
      return `${err.message}\nCaused by: ${cause.message}`;
    }
    return err.message;
  }
  return err instanceof Error ? (err.stack ?? err.message) : String(err);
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

  const graderFileName = `record-${slug(grader)}.zip`;
  await fs.writeFile(
    path.join(storageRoot, 'gradingfiles', graderFileName),
    await buildGraderZip(grader),
  );
  let type = SubmissionTypeEnum.PlainText;
  let content = '';
  if ('zip' in upload) {
    type = SubmissionTypeEnum.FileUpload;
    content = `record-${slug(caseId)}.zip`;
    await fs.writeFile(
      path.join(storageRoot, 'submissions', content),
      upload.zip,
    );
  } else {
    content = upload.text;
  }

  const run: RecordedRun = {
    grader,
    case: caseId,
    fixtureHash: await fixtureHash(grader, caseId),
    durationMs: 0,
    phase: GradingRunPhaseEnum.PREPARE,
    errorReason: null,
    errorDetail: null,
    exitCode: null,
    timedOut: false,
    stdout: null,
    stderr: null,
    stdoutTruncated: false,
    stderrTruncated: false,
    report: null,
    reportTruncated: false,
    rawOutput: null,
    result: null,
    activity: null,
  };

  const started = Date.now();
  const isolated = GRADERS[grader].isolated ?? false;
  let containers: GradingContainer | GradingPair | undefined;
  let jobDir: string | undefined;
  try {
    let files: JobFiles;
    try {
      files = await prepareWorkspace({
        // Job folders are named after this; keep clear of real submission ids
        submissionId: 900_000 + index,
        type,
        content,
        graderFileName,
        totalPoints: RECORD_POINTS,
        config,
        isolated,
      });
      jobDir = files.jobDir;
    } catch (err) {
      throw new GradingError(
        'Could not prepare the grading workspace (the submission or grading file is missing or unreadable)',
        { cause: err },
      );
    }

    if (isolated) {
      const image = { tag: platformImageOf(config).tag, graderBaked: false };
      containers = await GradingPair.start({
        files,
        config,
        graderImage: image,
        studentImage: image,
      });
    } else {
      containers = await GradingContainer.start(files, config);
    }
    await containers.prepare();
    const container =
      containers instanceof GradingPair ? containers.grader : containers;

    run.phase = GradingRunPhaseEnum.RUN;
    let before: WorkspaceSnapshot | null = null;
    if (config.recordActivity) {
      before = await container.snapshotWorkspace().catch(() => null);
      run.activity = {
        status: ActivityStatusEnum.FAILED,
        fileName: null,
        bytes: null,
        summary: null,
      };
    }
    const result = await container.run();
    Object.assign(run, {
      exitCode: result.exitCode,
      timedOut: result.timedOut,
      stdout: result.stdout,
      stderr: result.stderr,
      stdoutTruncated: result.stdoutTruncated,
      stderrTruncated: result.stderrTruncated,
    });

    if (config.reportFilePath) {
      const report = await container
        .readFile(config.reportFilePath, MAX_REPORT_BYTES)
        .catch(() => null);
      if (report) {
        run.report = report.content.toString('utf8');
        run.reportTruncated = report.truncated;
      }
    }

    if (config.recordActivity) {
      if (result.hostKilled) {
        run.activity = {
          status: ActivityStatusEnum.LOST,
          fileName: null,
          bytes: null,
          summary: null,
        };
      } else {
        const fileName = `${slug(key)}.log.gz`;
        const destination = path.join(RECORDED_ACTIVITY_DIR, fileName);
        const after = await container.snapshotWorkspace();
        const saved = await container.saveActivityLog(destination);
        if (saved.status === ActivityStatusEnum.FAILED) {
          await fs.rm(destination, { force: true });
        } else {
          const parser = await parseActivityLogFile(destination);
          const changes = before && after ? diffSnapshots(before, after) : [];
          const incomplete =
            !before || !after || before.truncated || after.truncated;
          run.activity = {
            status: saved.status,
            fileName,
            bytes: saved.bytes,
            summary: parser.summary(changes, config.graderDir, incomplete),
          };
        }
      }
    }

    if (result.timedOut) {
      throw new GradingError(
        `Grading timed out after ${config.timeoutSeconds} seconds`,
      );
    }
    if (result.exitCode !== 0) {
      throw new GradingError(`Grader exited with code ${result.exitCode}`);
    }

    run.phase = GradingRunPhaseEnum.READ_OUTPUT;
    const outputName = config.outputFilePath;
    const file = await container.readFile(outputName, MAX_OUTPUT_BYTES);
    if (!file) {
      throw new GradingError(`Grader did not write ${outputName}`);
    }
    const raw = file.content.toString('utf8');
    run.rawOutput = raw.slice(0, MAX_RAW_OUTPUT_CHARS);
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      throw new GradingError(`Grader output ${outputName} is not valid JSON`, {
        cause: err,
      });
    }
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      !('score' in parsed) ||
      !('feedbackHtml' in parsed) ||
      typeof parsed.score !== 'number' ||
      parsed.score < 0 ||
      typeof parsed.feedbackHtml !== 'string'
    ) {
      throw new GradingError(
        'Grader output must be {"score": <non-negative number>, "feedbackHtml": <string>}',
      );
    }
    // The seed graders also report what the score is out of, for rescaling
    const breakdown =
      'breakdown' in parsed &&
      typeof parsed.breakdown === 'object' &&
      parsed.breakdown !== null
        ? (parsed.breakdown as { earned?: unknown; possible?: unknown })
        : {};
    if (
      typeof breakdown.earned !== 'number' ||
      typeof breakdown.possible !== 'number'
    ) {
      throw new Error(
        `${key}: seed graders must write breakdown: { earned, possible } to out.json`,
      );
    }
    run.phase = null;
    run.result = {
      earned: breakdown.earned,
      possible: breakdown.possible,
      feedbackHtml: parsed.feedbackHtml,
    };
  } catch (err) {
    if (!(err instanceof GradingError)) {
      // A problem with this script or Docker, not a grading result worth seeding
      if (err instanceof Error && err.message.startsWith(key)) throw err;
      console.error(`  unexpected error for ${key}:`, err);
    }
    run.errorReason = toGradingErrorReason(err);
    run.errorDetail = detailOf(err);
  } finally {
    await containers?.remove();
    if (jobDir) await cleanupWorkspace(jobDir);
    run.durationMs = Date.now() - started;
  }
  return run;
}

async function main() {
  const filter = process.argv[2];
  const storageRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'seed-record-'));
  process.env.STORAGE_DIR = storageRoot;
  await fs.mkdir(path.join(storageRoot, 'gradingfiles'), { recursive: true });
  await fs.mkdir(path.join(storageRoot, 'submissions'), { recursive: true });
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
  await Promise.all(
    [...new Set(selected.map((r) => platformImageOf(configFor(r.grader))))].map(
      (image) => ensurePlatformImage(getDocker(), image),
    ),
  );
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

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => closeBuildLock());
