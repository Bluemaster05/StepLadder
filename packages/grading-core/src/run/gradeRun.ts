import { promises as fs } from 'fs';
import * as path from 'path';
import type { ResolvedGraderConfig } from '../config/resolvedConfig';
import { sanitizeFeedbackHtml } from '../feedback/sanitizeHtml';
import { getLogger } from '../util/logger';
import { stackOf } from '../util/stackOf';
import {
  ActivityStatusEnum,
  diffSnapshots,
  parseActivityLogFile,
  type ActivitySummary,
  type WorkspaceSnapshot,
} from './activityLog';
import { cleanupWorkspace } from './cleanupWorkspace';
import {
  type ContainerResult,
  GradingContainer,
  type RunImage,
} from './dockerRunner';
import { GradingError, toGradingErrorReason } from './gradingError';
import { GradingRunPhaseEnum } from './gradingRunPhase';
import {
  type JobFiles,
  prepareWorkspace,
  type StudentAnswer,
} from './prepareWorkspace';

const logger = getLogger('GradeRun');

export const MAX_RAW_OUTPUT_CHARS = 64 * 1024;
export const MAX_ERROR_DETAIL_CHARS = 16 * 1024;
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

export interface GradeRunInput {
  /** The config as the run uses it, platform caps already applied. */
  config: ResolvedGraderConfig;
  /** The setup or grader image to run in, when it isn't simply the config's platform image. */
  runImage?: RunImage;
  /** The teacher's grader zip, on this machine. */
  graderZip: string;
  answer: StudentAnswer;
  totalPoints: number;
  /** A temp folder of this run's own (see getJobDir); removed when the run ends. */
  jobDir: string;
  /** Where the activity log is kept, when the config records one. */
  activityLogPath?: string;
  /** Names the run in log lines, e.g. "run 12". */
  label?: string;
}

export interface GradeRunHooks {
  /** Called as the run moves through its phases, e.g. to show progress. */
  onPhase?: (phase: GradingRunPhaseEnum) => void;
}

export type GradeRunResult =
  | {
      ok: true;
      /** The score the grader reported (not capped at the step's points). */
      score: number;
      /** The feedback exactly as the grader wrote it. */
      rawFeedbackHtml: string;
      /** The feedback as students see it, cleaned of scripts and the like. */
      feedbackHtml: string;
      outcome: RunOutcome;
    }
  | {
      ok: false;
      error: unknown;
      /** Safe to show students, teachers and TAs. */
      reason: string;
      /** Staff-only explanation: the message plus whatever caused it. */
      detail: string;
      outcome: RunOutcome;
    };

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

/**
 * Grades one submission: lays out the workspace, runs the grader in its container, and
 * reads what it wrote. Never throws for a grading failure; the result says what went
 * wrong, with everything the run found out on the way. The container and job folder are
 * always removed.
 */
export async function gradeRun(
  input: GradeRunInput,
  hooks: GradeRunHooks = {},
): Promise<GradeRunResult> {
  const { config } = input;
  const outcome: RunOutcome = {};
  const enter = (phase: GradingRunPhaseEnum) => {
    outcome.phase = phase;
    hooks.onPhase?.(phase);
  };
  let container: GradingContainer | undefined;

  try {
    enter(GradingRunPhaseEnum.PREPARE);
    let files: JobFiles;
    try {
      files = await prepareWorkspace({
        jobDir: input.jobDir,
        graderZip: input.graderZip,
        answer: input.answer,
        totalPoints: input.totalPoints,
        config,
      });
    } catch (err) {
      throw new GradingError(
        'Could not prepare the grading workspace (the submission or grading file is missing or unreadable)',
        { cause: err },
      );
    }

    container = await GradingContainer.start(files, config, input.runImage);
    // Unzips inside the container, so a zip bomb can only fill its capped space
    await container.prepare();

    enter(GradingRunPhaseEnum.RUN);
    let before: WorkspaceSnapshot | null = null;
    if (config.recordActivity) {
      before = await container.snapshotWorkspace().catch(() => null);
      // Replaced once the log is saved; stays FAILED if the run never gets there
      outcome.activity = { status: ActivityStatusEnum.FAILED };
    }
    const result = await container.run();
    Object.assign(outcome, result);
    // Kept whatever happened next: a report is most useful when the run failed
    Object.assign(outcome, await readReport(container, config));
    if (config.recordActivity) {
      outcome.activity = await saveActivity(container, input, before, result);
    }
    if (result.timedOut) {
      throw new GradingError(
        `Grading timed out after ${config.timeoutSeconds} seconds`,
      );
    }
    if (result.exitCode !== 0) {
      throw new GradingError(`Grader exited with code ${result.exitCode}`);
    }

    enter(GradingRunPhaseEnum.READ_OUTPUT);
    const parsed = await readGradingOutput(container, config, outcome);
    outcome.phase = null;
    outcome.reportedScore = parsed.score;
    return {
      ok: true,
      score: parsed.score,
      rawFeedbackHtml: parsed.feedbackHtml,
      feedbackHtml: sanitizeFeedbackHtml(parsed.feedbackHtml),
      outcome,
    };
  } catch (err) {
    return {
      ok: false,
      error: err,
      reason: toGradingErrorReason(err),
      detail: errorDetailOf(err),
      outcome,
    };
  } finally {
    await container?.remove();
    await cleanupWorkspace(input.jobDir);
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

async function readGradingOutput(
  container: GradingContainer,
  config: ResolvedGraderConfig,
  outcome: RunOutcome,
): Promise<{ score: number; feedbackHtml: string }> {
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

  //Validate grading output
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

/**
 * Save the run's activity log and summarize it. Best effort: a problem here is recorded
 * on the run but never changes its grade.
 */
async function saveActivity(
  container: GradingContainer,
  input: GradeRunInput,
  before: WorkspaceSnapshot | null,
  result: ContainerResult,
): Promise<ActivityRecord> {
  // The log lived in the container's memory, which went with it
  if (result.hostKilled) {
    return { status: ActivityStatusEnum.LOST };
  }
  const destination = input.activityLogPath;
  if (!destination) {
    return { status: ActivityStatusEnum.FAILED };
  }
  try {
    const after = await container.snapshotWorkspace();
    await fs.mkdir(path.dirname(destination), { recursive: true });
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
      fileName: path.basename(destination),
      bytes: saved.bytes,
      summary: parser.summary(
        changes,
        input.config.graderDir,
        snapshotsIncomplete,
      ),
    };
  } catch (err) {
    logger.error(
      `Failed to save the activity log for ${input.label ?? 'this run'}`,
      stackOf(err),
    );
    await fs.rm(destination, { force: true }).catch(() => undefined);
    return { status: ActivityStatusEnum.FAILED };
  }
}
