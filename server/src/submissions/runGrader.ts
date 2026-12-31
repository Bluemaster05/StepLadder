import { Logger } from '@nestjs/common';
import { promises as fs } from 'fs';
import * as path from 'path';
import {
  type ContainerResult,
  type OutputListener,
  GradingContainer,
  type RunImage,
} from './dockerRunner';
import {
  ActivityStatusEnum,
  diffSnapshots,
  parseActivityLogFile,
  type ActivitySummary,
  type WorkspaceSnapshot,
} from './activityLog';
import { GradingError } from './gradingError';
import { GradingPair } from './gradingPair';
import { GradingRunPhaseEnum } from '../grading-runs/enums/gradingRunPhase.enum';
import type { ResolvedGraderConfig } from '../grader-configs/graderConfigStore';
import type { JobFiles } from './prepareWorkspace';
import { stackOf } from '../logging/stackOf';

const logger = new Logger('RunGrader');

export const MAX_RAW_OUTPUT_CHARS = 64 * 1024;
// Same cap as each of stdout and stderr
export const MAX_REPORT_BYTES = 256 * 1024;
// Grader output is parsed whole, so it must fit; anything bigger fails the run
export const MAX_OUTPUT_BYTES = 2 * 1024 * 1024;

export interface ActivityRecord {
  status: ActivityStatusEnum;
  fileName?: string | null;
  bytes?: number | null;
  summary?: ActivitySummary | null;
}

/** What a run found out before it finished; saved on the run either way. */
export interface RunOutcome {
  phase?: GradingRunPhaseEnum | null;
  exitCode?: number | null;
  timedOut?: boolean;
  stdout?: string;
  stderr?: string;
  stdoutTruncated?: boolean;
  stderrTruncated?: boolean;
  rawOutput?: string | null;
  reportedScore?: number | null;
  report?: string | null;
  reportTruncated?: boolean;
  activity?: ActivityRecord;
}

export interface RunGraderHooks {
  /** The workspace is laid out and the grader hasn't started. Best effort: errors are logged. */
  afterPrepare?: (container: GradingContainer) => Promise<void>;
  /** The grader command has finished (or timed out). Best effort: errors are logged. */
  afterRun?: (
    container: GradingContainer,
    result: ContainerResult,
  ) => Promise<void>;
  /** The grader's stdout and stderr as they arrive. Must not throw. */
  onOutput?: OutputListener;
}

export interface RunGraderInput {
  config: ResolvedGraderConfig;
  /** The platform, setup or grader image the run uses. */
  runImage: RunImage;
  /**
   * Run the submission in a container of its own, from this image (see GradingPair). The
   * files must be prepared with `isolated` on.
   */
  studentImage?: RunImage;
  /** The host files from prepareWorkspace / prepareJobFiles. */
  files: JobFiles;
  /**
   * Filled in as the run goes, so the caller still has it when this throws. Its phase is
   * moved through PREPARE, RUN and READ_OUTPUT, and set to null on success.
   */
  outcome: RunOutcome;
  /** Where to save the activity log, when the config records one. */
  activityLog?: { dir: string; fileName: string };
  /** Names the run in log lines, e.g. "run 12". */
  label: string;
  hooks?: RunGraderHooks;
}

export interface GraderOutput {
  /** The score the grader reported (not capped at the step's points). */
  score: number;
  /** The feedback exactly as the grader wrote it. */
  feedbackHtml: string;
}

/**
 * Runs a grader in its container: lays the workspace out, runs the command, and reads
 * what it wrote. Throws a GradingError (or whatever went wrong) when the run fails; the
 * outcome passed in holds everything found on the way. Its containers are always removed.
 */
export async function runGrader(input: RunGraderInput): Promise<GraderOutput> {
  const { config, outcome } = input;
  outcome.phase = GradingRunPhaseEnum.PREPARE;
  let containers: GradingContainer | GradingPair | undefined;
  try {
    containers = input.studentImage
      ? await GradingPair.start({
          files: input.files,
          config,
          graderImage: input.runImage,
          studentImage: input.studentImage,
        })
      : await GradingContainer.start(input.files, config, input.runImage);
    const started =
      containers instanceof GradingPair ? containers.grader : containers;
    // Unzips inside the container, so a zip bomb can only fill its capped space
    await containers.prepare();
    await runHook('afterPrepare', input.label, () =>
      input.hooks?.afterPrepare?.(started),
    );

    return await runInContainer(started, { ...input, stopLeftovers: true });
  } finally {
    await containers?.remove();
  }
}

/**
 * Runs the grader's command in a container whose workspace is already laid out, and reads
 * what it wrote. A playground shell session calls this on its own long-lived container, where
 * the teacher's terminals must keep running.
 */
export async function runInContainer(
  started: GradingContainer,
  input: Pick<
    RunGraderInput,
    'config' | 'outcome' | 'activityLog' | 'label' | 'hooks'
  > & {
    /** Kill what the grader left running before its results are read. */
    stopLeftovers?: boolean;
  },
): Promise<GraderOutput> {
  const { config, outcome } = input;
  outcome.phase = GradingRunPhaseEnum.RUN;
  let before: WorkspaceSnapshot | null = null;
  if (config.recordActivity) {
    before = await started.snapshotWorkspace().catch(() => null);
    // Replaced once the log is saved; stays FAILED if the run never gets there
    outcome.activity = { status: ActivityStatusEnum.FAILED };
  }
  const result = await started.run(input.hooks?.onOutput, {
    stopLeftovers: input.stopLeftovers,
  });
  Object.assign(outcome, result);
  // Kept whatever happened next: a report is most useful when the run failed
  Object.assign(outcome, await readReport(started, config));
  if (config.recordActivity && input.activityLog) {
    outcome.activity = await saveActivity(
      started,
      config,
      before,
      result,
      input.activityLog,
      input.label,
    );
  }
  if (!result.hostKilled) {
    await runHook('afterRun', input.label, () =>
      input.hooks?.afterRun?.(started, result),
    );
  }
  if (result.timedOut) {
    throw new GradingError(
      `Grading timed out after ${config.timeoutSeconds} seconds`,
    );
  }
  if (result.exitCode !== 0) {
    throw new GradingError(`Grader exited with code ${result.exitCode}`);
  }

  outcome.phase = GradingRunPhaseEnum.READ_OUTPUT;
  const parsed = await readGradingOutput(started, config, outcome);
  outcome.phase = null;
  outcome.reportedScore = parsed.score;
  return parsed;
}

async function runHook(
  name: string,
  label: string,
  hook: () => Promise<void> | undefined,
) {
  try {
    await hook();
  } catch (err) {
    logger.error(`The ${name} step failed for ${label}`, stackOf(err));
  }
}

/**
 * Save the run's activity log and summarize it. Best effort: a problem here is recorded
 * on the run but never changes its grade.
 */
async function saveActivity(
  container: GradingContainer,
  config: ResolvedGraderConfig,
  before: WorkspaceSnapshot | null,
  result: ContainerResult,
  { dir, fileName }: { dir: string; fileName: string },
  label: string,
): Promise<ActivityRecord> {
  // The log lived in the container's memory, which went with it
  if (result.hostKilled) {
    return { status: ActivityStatusEnum.LOST };
  }
  const destination = path.join(dir, fileName);
  try {
    const after = await container.snapshotWorkspace();
    await fs.mkdir(dir, { recursive: true });
    const saved = await container.saveActivityLog(destination);
    if (saved.status === ActivityStatusEnum.FAILED) {
      await fs.rm(destination, { force: true });
      return { status: ActivityStatusEnum.FAILED };
    }

    const parser = await parseActivityLogFile(destination);
    const changes = before && after ? diffSnapshots(before, after) : [];
    const snapshotsIncomplete =
      !before || !after || before.truncated || after.truncated;
    return {
      status: saved.status,
      fileName,
      bytes: saved.bytes,
      summary: parser.summary(changes, config.graderDir, snapshotsIncomplete),
    };
  } catch (err) {
    logger.error(`Failed to save the activity log for ${label}`, stackOf(err));
    await fs.rm(destination, { force: true }).catch(() => undefined);
    return { status: ActivityStatusEnum.FAILED };
  }
}

/** The config's optional report file, capped, if the grader wrote one. */
async function readReport(
  container: GradingContainer,
  config: ResolvedGraderConfig,
): Promise<Pick<RunOutcome, 'report' | 'reportTruncated'>> {
  if (!config.reportFilePath) return {};
  // Best effort: after a timeout the container may already be killed, and losing the
  // report must not hide why the run failed
  const file = await container
    .readFile(config.reportFilePath, MAX_REPORT_BYTES)
    .catch(() => null);
  // Optional: the grader didn't write one
  if (!file) return {};
  return {
    report: file.content.toString('utf8'),
    reportTruncated: file.truncated,
  };
}

/** Reads and checks the grader's out.json. */
export async function readGradingOutput(
  container: Pick<GradingContainer, 'readFile'>,
  config: ResolvedGraderConfig,
  outcome: RunOutcome,
): Promise<GraderOutput> {
  const outputName = config.outputFilePath;
  const file = await container.readFile(outputName, MAX_OUTPUT_BYTES);
  if (!file) {
    throw new GradingError(`Grader did not write ${outputName}`);
  }
  if (file.truncated) {
    throw new GradingError(
      `Grader output ${outputName} is larger than ${MAX_OUTPUT_BYTES / 1024 / 1024} MB`,
    );
  }
  const raw = file.content.toString('utf8');
  outcome.rawOutput = raw.slice(0, MAX_RAW_OUTPUT_CHARS);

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
    !Number.isFinite(parsed.score) ||
    parsed.score < 0 ||
    typeof parsed.feedbackHtml !== 'string'
  ) {
    throw new GradingError(
      'Grader output must be {"score": <non-negative number>, "feedbackHtml": <string>}',
    );
  }

  return { score: parsed.score, feedbackHtml: parsed.feedbackHtml };
}

const MAX_ERROR_DETAIL_CHARS = 16 * 1024;

function describeCause(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  if (typeof cause === 'string') return cause;
  try {
    return JSON.stringify(cause);
  } catch {
    return 'unknown cause';
  }
}

/** Staff-only explanation of a failure: the message plus whatever caused it. */
export function errorDetailOf(err: unknown): string {
  let detail: string;
  if (err instanceof GradingError) {
    const cause: unknown = err.cause;
    detail =
      cause === undefined
        ? err.message
        : `${err.message}\nCaused by: ${describeCause(cause)}`;
  } else if (err instanceof Error) {
    detail = err.stack ?? err.message;
  } else {
    detail = String(err);
  }
  return detail.slice(0, MAX_ERROR_DETAIL_CHARS);
}
