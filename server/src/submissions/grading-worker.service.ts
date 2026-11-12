import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { DelayedError, Job, Worker } from 'bullmq';
import { GradingJobData } from './types/GradingJobData';
import { EntityManager, wrap } from '@mikro-orm/postgresql';
import { getJobDir, type JobFiles, prepareWorkspace } from './prepareWorkspace';
import { getQueuePrefix, getRedisConnection } from './redisConnection';
import { cleanupWorkspace } from './cleanupWorkspace';
import { Submission } from './entities/submission.entity';
import { GradingContainer, warmGraderImages } from './dockerRunner';
import type { ContainerResult } from './dockerRunner';
import {
  ActivityStatusEnum,
  diffSnapshots,
  parseActivityLogFile,
  type ActivitySummary,
  type WorkspaceSnapshot,
} from './activityLog';
import { getActivityLogsDir } from '../common/functions/storagePaths';
import { removeOrphanedActivityLogs } from './activityLogFiles';
import { promises as fs } from 'fs';
import * as path from 'path';
import * as os from 'os';
import { StepCompletionService } from './step-completion.service';
import { GradingQueueService } from './grading-queue.service';
import {
  FINAL_GRADING_STATUSES,
  GradingStatusEnum,
} from './enums/gradingStatus.enum';
import {
  GradingError,
  StaleGradingJobError,
  toGradingErrorReason,
} from './gradingError';
import { GradingRun } from '../grading-runs/entities/grading-run.entity';
import { GradingRunPhaseEnum } from '../grading-runs/enums/gradingRunPhase.enum';
import { GradingRunTriggerEnum } from '../grading-runs/enums/gradingRunTrigger.enum';
import { createQueuedRun } from '../grading-runs/createQueuedRun';
import {
  getPlatformSettings,
  resolveConfigForStep,
  type ResolvedGraderConfig,
} from '../grader-configs/graderConfigStore';
import {
  currentLogContext,
  type LogContext,
  runWithLogContext,
} from '../logging/logContext';
import { LogSourceEnum } from '../logging/enums/logSource.enum';
import { stackOf } from '../logging/stackOf';
import { sanitizeFeedbackHtml } from '../common/functions/sanitizeHtml';
import { GraderImageBuilder } from '../grader-images/graderImageBuilder';

// Skip submissions queued this recently: create() saves the submission just before adding its job
const ORPHAN_GRACE_MS = 60_000;
const MAX_RAW_OUTPUT_CHARS = 64 * 1024;
const MAX_ERROR_DETAIL_CHARS = 16 * 1024;
// Same cap as each of stdout and stderr
const MAX_REPORT_BYTES = 256 * 1024;
// Grader output is parsed whole, so it must fit; anything bigger fails the run
const MAX_OUTPUT_BYTES = 2 * 1024 * 1024;
const WORKER_ID = `${os.hostname()}:${process.pid}`;
// A job whose grader image is still building checks again this often
const IMAGE_WAIT_POLL_MS = 15_000;
// Extra wait on top of the platform build limit before the run builds the image itself
const IMAGE_WAIT_MARGIN_SECONDS = 600;

/** What a run found out before it finished; saved on the GradingRun either way. */
interface RunOutcome {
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

interface ActivityRecord {
  status: ActivityStatusEnum;
  fileName?: string | null;
  bytes?: number | null;
  summary?: ActivitySummary | null;
}

function describeCause(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  if (typeof cause === 'string') return cause;
  try {
    return JSON.stringify(cause);
  } catch {
    return 'unknown cause';
  }
}

/** Logs while a job runs are tagged with its run, submission and the request that queued it. */
function jobLogContext(job: Job<GradingJobData>): LogContext {
  return {
    source: LogSourceEnum.WORKER,
    requestId: job.data.requestId,
    gradingRunId: job.data.runId,
    submissionId: job.data.submissionId,
    errorCount: 0,
    warnCount: 0,
  };
}

/** Staff-only explanation of a failure: the message plus whatever caused it. */
function errorDetailOf(err: unknown): string {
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

@Injectable()
export class GradingWorker
  implements OnModuleInit, OnApplicationBootstrap, OnModuleDestroy
{
  private worker?: Worker<GradingJobData>;
  private readonly logger = new Logger(GradingWorker.name);

  constructor(
    private readonly entityManager: EntityManager,
    private readonly stepCompletionService: StepCompletionService,
    private readonly gradingQueueService: GradingQueueService,
    private readonly imageBuilder: GraderImageBuilder,
  ) {}

  async onApplicationBootstrap() {
    // Not awaited: startup shouldn't wait on a Docker build, and runs build on demand anyway
    void warmGraderImages().catch((err: unknown) =>
      this.logger.error('Failed to build grader images', stackOf(err)),
    );
    void removeOrphanedActivityLogs(this.entityManager.fork()).catch(
      (err: unknown) =>
        this.logger.error('Failed to clean up old activity logs', stackOf(err)),
    );
    try {
      await this.recoverOrphanedSubmissions();
    } catch (err) {
      this.logger.error(
        'Failed to recover orphaned grading submissions',
        stackOf(err),
      );
    }
  }

  /**
   * Submissions left QUEUED or RUNNING with no job in the queue will never finish on their
   * own (the job was removed, Redis was flushed, ...). Mark them ERROR so teachers can
   * re-run or grade them. Jobs that stalled when the process died are still in the queue,
   * and BullMQ retries those itself.
   */
  private async recoverOrphanedSubmissions() {
    const em = this.entityManager.fork();
    const unfinished = await em.find(Submission, {
      status: { $in: [GradingStatusEnum.QUEUED, GradingStatusEnum.RUNNING] },
      gradingQueuedAt: { $lt: new Date(Date.now() - ORPHAN_GRACE_MS) },
    });
    if (unfinished.length === 0) {
      return;
    }

    const jobs = await this.gradingQueueService.queue.getJobs([
      'active',
      'waiting',
      'delayed',
      'prioritized',
      'paused',
    ]);
    const queuedIds = new Set(
      jobs.filter((job) => job?.data).map((job) => job.data.submissionId),
    );

    for (const submission of unfinished) {
      if (!queuedIds.has(submission.id)) {
        this.logger.warn(
          `Submission ${submission.id} was ${submission.status} with no grading job; marking it as errored`,
        );
        await this.applyError(
          submission.id,
          'Grading was interrupted before it finished',
          em,
          {
            detail:
              'No job for this run was left in the queue when a worker started (the job was removed or Redis was cleared).',
          },
        );
      }
    }
  }

  onModuleInit() {
    try {
      this.worker = new Worker<GradingJobData>(
        'grading',
        async (job, token) =>
          runWithLogContext(jobLogContext(job), async () => {
            const { type, content, instructorCodeName, submissionId } =
              job.data;

            // Fork the EntityManager for this worker context
            const em = this.entityManager.fork();

            const submission = await em.findOne(
              Submission,
              { id: submissionId },
              { populate: ['solution.step'] },
            );
            if (!submission) {
              throw new StaleGradingJobError(
                `Submission with id ${submissionId} not found`,
              );
            }
            // RUNNING is allowed so a job that stalled when the process died can be picked up again
            const isAwaitingGrade =
              submission.status === GradingStatusEnum.QUEUED ||
              submission.status === GradingStatusEnum.RUNNING;
            if (!isAwaitingGrade || (submission.content ?? '') !== content) {
              throw new StaleGradingJobError(
                `Job does not match submission ${submissionId} (status ${submission.status}); skipping it`,
              );
            }

            // A setup or grader image that still needs building is built on the
            // grader-images queue; this job waits for it rather than building it here,
            // which would hold the only grading slot for the whole build
            if (await this.waitForImage(em, job, submission, token)) {
              throw new DelayedError();
            }

            const run = await this.startRun(em, job, submission);
            // A retry after a crash records into a new run
            const logContext = currentLogContext();
            if (logContext) logContext.gradingRunId = run.id;
            wrap(submission).assign({
              status: GradingStatusEnum.RUNNING,
              gradingStartedAt: run.startedAt,
              gradingFinishedAt: null,
              gradingError: null,
            });
            await em.flush();

            const totalPoints = submission.solution.step.points;
            const jobDir = getJobDir(submissionId);
            const outcome: RunOutcome = { phase: GradingRunPhaseEnum.PREPARE };
            let container: GradingContainer | undefined;

            try {
              // The step's config as it is now, so a re-run picks up config fixes
              const config = await resolveConfigForStep(
                em,
                submission.solution.step.id,
              );
              wrap(run).assign({ configSnapshot: config, image: config.image });
              await em.flush();

              outcome.phase = GradingRunPhaseEnum.SETUP;
              // The platform image, or the config's setup/grader image (built if missing)
              const runImage = await this.imageBuilder.imageForRun(
                em,
                config,
                instructorCodeName,
              );
              wrap(run).assign({
                imageTag: runImage.tag,
                imageBuild: runImage.build,
              });
              await em.flush();
              outcome.phase = GradingRunPhaseEnum.PREPARE;

              let files: JobFiles;
              try {
                files = await prepareWorkspace({
                  submissionId,
                  type,
                  content,
                  graderFileName: instructorCodeName,
                  totalPoints,
                  config,
                });
              } catch (err) {
                throw new GradingError(
                  'Could not prepare the grading workspace (the submission or grading file is missing or unreadable)',
                  { cause: err },
                );
              }

              container = await GradingContainer.start(files, config, runImage);
              // Unzips inside the container, so a zip bomb can only fill its capped space
              await container.prepare();

              outcome.phase = GradingRunPhaseEnum.RUN;
              let before: WorkspaceSnapshot | null = null;
              if (config.recordActivity) {
                before = await container.snapshotWorkspace().catch(() => null);
                // Replaced once the log is saved; stays FAILED if the run never gets there
                outcome.activity = { status: ActivityStatusEnum.FAILED };
              }
              const result = await container.run();
              Object.assign(outcome, result);
              // Kept whatever happened next: a report is most useful when the run failed
              Object.assign(outcome, await this.readReport(container, config));
              if (config.recordActivity) {
                outcome.activity = await this.saveActivity(
                  container,
                  run,
                  config,
                  before,
                  result,
                );
              }
              if (result.timedOut) {
                throw new GradingError(
                  `Grading timed out after ${config.timeoutSeconds} seconds`,
                );
              }
              if (result.exitCode !== 0) {
                throw new GradingError(
                  `Grader exited with code ${result.exitCode}`,
                );
              }

              outcome.phase = GradingRunPhaseEnum.READ_OUTPUT;
              const parsed = await this.readGradingOutput(
                container,
                config,
                outcome,
              );
              outcome.phase = null;
              outcome.reportedScore = parsed.score;

              // Cap score at total points if it exceeds
              const finalScore = Math.min(parsed.score, totalPoints);
              await this.applyGrade(
                submissionId,
                finalScore,
                parsed.feedbackHtml,
                em,
                { run, outcome },
              );
            } catch (err) {
              await this.applyError(
                submissionId,
                toGradingErrorReason(err),
                em,
                {
                  run,
                  outcome,
                  detail: errorDetailOf(err),
                },
              );
              throw err;
            } finally {
              await container?.remove();
              await cleanupWorkspace(jobDir);
            }
          }),
        {
          connection: getRedisConnection(),
          prefix: getQueuePrefix(),
          concurrency: 1,
        },
      );

      this.worker.on('error', (err) =>
        this.logger.error('Worker error', stackOf(err)),
      );
      this.worker.on('failed', (job, err) => {
        if (!job) {
          this.logger.error('A grading job failed', stackOf(err));
          return;
        }
        runWithLogContext(jobLogContext(job), () => {
          // Graders failing, timing out or meeting a stale job are expected outcomes, not app bugs
          if (
            err instanceof GradingError ||
            err instanceof StaleGradingJobError
          ) {
            this.logger.warn(`Job ${job.id} failed: ${err.message}`);
          } else {
            this.logger.error(`Job ${job.id} failed`, stackOf(err));
          }
          // Covers failures that never reached the processor's catch, e.g. a job
          // that stalled too many times after the process died mid-grade.
          // A stale job isn't this submission's, so leave the submission alone.
          if (!(err instanceof StaleGradingJobError)) {
            void this.applyErrorIfUnfinished(
              job.data.submissionId,
              'Grading job failed before it could finish',
              errorDetailOf(err),
            );
          }
          // Its run will never be picked up, so don't leave it QUEUED forever
          if (job.data.runId && err instanceof StaleGradingJobError) {
            void this.closeSkippedRun(job.data.runId, err.message);
          }
        });
      });
      this.worker.on('completed', (job) =>
        this.logger.log(`Job ${job.id} completed`),
      );
    } catch (err) {
      this.logger.error('Failed to initialize GradingWorker', stackOf(err));
      throw err;
    }
  }

  async onModuleDestroy() {
    if (this.worker) {
      await this.worker.close();
    }
  }

  /**
   * True when the job was delayed to wait for its grader image. Gives up waiting (and lets
   * the run build the image itself) after the platform's build limit plus a margin, so a
   * lost build job can't hold a submission forever. Problems working this out are left to
   * the run, which reports them.
   */
  private async waitForImage(
    em: EntityManager,
    job: Job<GradingJobData>,
    submission: Submission,
    token: string | undefined,
  ): Promise<boolean> {
    if (!token) return false;
    let pending: boolean;
    try {
      const config = await resolveConfigForStep(
        em,
        submission.solution.step.id,
      );
      pending = await this.imageBuilder.isImagePending(
        em,
        config,
        job.data.instructorCodeName,
      );
    } catch {
      return false;
    }
    if (!pending) return false;

    const waitingSince = job.data.imageWaitSince ?? Date.now();
    const { maxBuildSeconds } = await getPlatformSettings(em);
    const waitLimitMs = (maxBuildSeconds + IMAGE_WAIT_MARGIN_SECONDS) * 1000;
    if (Date.now() - waitingSince > waitLimitMs) {
      this.logger.warn(
        `Submission ${submission.id} waited over ${Math.round(waitLimitMs / 1000)}s for its grader image; building it in the run`,
      );
      return false;
    }
    if (job.data.imageWaitSince === undefined) {
      await job.updateData({ ...job.data, imageWaitSince: waitingSince });
    }
    await job.moveToDelayed(Date.now() + IMAGE_WAIT_POLL_MS, token);
    return true;
  }

  /**
   * Find this job's QUEUED run and mark it RUNNING. If the run is already RUNNING, the
   * worker that had it died mid-run: close that run and record this attempt as a new one.
   */
  private async startRun(
    em: EntityManager,
    job: Job<GradingJobData>,
    submission: Submission,
  ): Promise<GradingRun> {
    const { runId, instructorCodeName } = job.data;
    // Jobs queued before runs existed have no runId; use the backfilled run
    let run = runId
      ? await em.findOne(GradingRun, { id: runId, submission: submission.id })
      : await em.findOne(
          GradingRun,
          {
            submission: submission.id,
            status: {
              $in: [GradingStatusEnum.QUEUED, GradingStatusEnum.RUNNING],
            },
          },
          { orderBy: { runNumber: 'desc' } },
        );

    // A finished run means this job was already graded, and the submission is queued
    // again for a newer run (e.g. a regrade) that has its own job
    if (run && FINAL_GRADING_STATUSES.includes(run.status)) {
      throw new StaleGradingJobError(
        `Run ${run.id} for submission ${submission.id} already finished (status ${run.status}); skipping it`,
      );
    }

    if (!run || run.status !== GradingStatusEnum.QUEUED) {
      if (run?.status === GradingStatusEnum.RUNNING) {
        wrap(run).assign({
          status: GradingStatusEnum.ERROR,
          finishedAt: new Date(),
          errorReason: 'The grading worker stopped before this run finished',
          errorDetail: `Worker ${run.workerId ?? 'unknown'} stopped (crashed or was shut down) mid-run. The job was retried as a new run.`,
        });
      }
      // No usable run: a crash retry, or a job queued before runs were recorded
      run = await createQueuedRun(
        em,
        submission,
        run
          ? GradingRunTriggerEnum.RETRY_AFTER_CRASH
          : GradingRunTriggerEnum.SUBMISSION,
        { graderFileName: instructorCodeName },
      );
      run.jobId = job.id ?? null;
      await em.flush();
      // So a crash during this attempt is attributed to the new run
      await job.updateData({ ...job.data, runId: run.id });
    }

    wrap(run).assign({
      status: GradingStatusEnum.RUNNING,
      startedAt: new Date(),
      workerId: WORKER_ID,
      graderFileName: instructorCodeName,
    });
    return run;
  }

  /**
   * Save the run's activity log and summarize it. Best effort: a problem here is recorded
   * on the run but never changes its grade.
   */
  private async saveActivity(
    container: GradingContainer,
    run: GradingRun,
    config: ResolvedGraderConfig,
    before: WorkspaceSnapshot | null,
    result: ContainerResult,
  ): Promise<ActivityRecord> {
    // The log lived in the container's memory, which went with it
    if (result.hostKilled) {
      return { status: ActivityStatusEnum.LOST };
    }
    const fileName = `run-${run.id}.log.gz`;
    const destination = path.join(getActivityLogsDir(), fileName);
    try {
      const after = await container.snapshotWorkspace();
      await fs.mkdir(getActivityLogsDir(), { recursive: true });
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
      this.logger.error(
        `Failed to save the activity log for run ${run.id}`,
        stackOf(err),
      );
      await fs.rm(destination, { force: true }).catch(() => undefined);
      return { status: ActivityStatusEnum.FAILED };
    }
  }

  /** The config's optional report file, capped, if the grader wrote one. */
  private async readReport(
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

  private async readGradingOutput(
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

  /** Save what the run found, whether it succeeded or failed. */
  private recordOutcome(run: GradingRun, outcome: RunOutcome) {
    wrap(run).assign({
      phase: outcome.phase ?? null,
      exitCode: outcome.exitCode ?? null,
      timedOut: outcome.timedOut ?? false,
      stdout: outcome.stdout ?? null,
      stderr: outcome.stderr ?? null,
      stdoutTruncated: outcome.stdoutTruncated ?? false,
      stderrTruncated: outcome.stderrTruncated ?? false,
      rawOutput: outcome.rawOutput ?? null,
      reportedScore: outcome.reportedScore ?? null,
      report: outcome.report ?? null,
      reportTruncated: outcome.reportTruncated ?? false,
      ...(outcome.activity && {
        activityStatus: outcome.activity.status,
        activityFileName: outcome.activity.fileName ?? null,
        activityBytes: outcome.activity.bytes ?? null,
        activitySummary: outcome.activity.summary ?? null,
      }),
      finishedAt: new Date(),
    });
  }

  async applyGrade(
    submissionId: number,
    score: number,
    feedbackHtml: string,
    em?: EntityManager,
    record?: { run: GradingRun; outcome: RunOutcome },
  ) {
    const entityManager = em || this.entityManager;
    const submission = await entityManager.findOne(
      Submission,
      { id: submissionId },
      { populate: ['solution.step'] },
    );
    if (!submission) {
      throw new Error(`Submission with id ${submissionId} not found`);
    }
    // Grader scripts are written by teachers, so their feedback is cleaned like any other
    const feedback = sanitizeFeedbackHtml(feedbackHtml);
    wrap(submission).assign({
      grade: score,
      feedback_html: feedback,
      status: GradingStatusEnum.GRADED,
      gradingError: null,
      gradingFinishedAt: new Date(),
    });
    if (record) {
      this.recordOutcome(record.run, record.outcome);
      wrap(record.run).assign({
        status: GradingStatusEnum.GRADED,
        finalScore: score,
        feedbackHtml: feedback,
        errorReason: null,
        errorDetail: null,
      });
    }
    await entityManager.flush();

    // After auto-grading, evaluate step completion
    try {
      await this.stepCompletionService.evaluateStepCompletion(
        submission.solution,
        entityManager,
      );
    } catch (err) {
      this.logger.error(
        'Error evaluating step completion after auto-grade',
        stackOf(err),
      );
    }
  }

  /**
   * Record a grading failure on the submission and its run. No grade is stored, so it
   * can't be mistaken for a real 0. Without a run, closes the submission's unfinished one.
   */
  async applyError(
    submissionId: number,
    reason: string,
    em?: EntityManager,
    record: { run?: GradingRun; outcome?: RunOutcome; detail?: string } = {},
  ) {
    const entityManager = em || this.entityManager;
    const submission = await entityManager.findOne(
      Submission,
      { id: submissionId },
      { populate: ['solution.step'] },
    );
    if (!submission) {
      return;
    }
    wrap(submission).assign({
      grade: null,
      feedback_html: '',
      status: GradingStatusEnum.ERROR,
      gradingError: reason,
      gradingFinishedAt: new Date(),
    });

    const run =
      record.run ??
      (await entityManager.findOne(
        GradingRun,
        {
          submission: submissionId,
          status: {
            $in: [GradingStatusEnum.QUEUED, GradingStatusEnum.RUNNING],
          },
        },
        { orderBy: { runNumber: 'desc' } },
      ));
    if (run) {
      this.recordOutcome(run, record.outcome ?? {});
      wrap(run).assign({
        status: GradingStatusEnum.ERROR,
        errorReason: reason,
        errorDetail: record.detail ?? null,
      });
    }
    await entityManager.flush();

    // The attempt still counts, so ATTEMPT_THRESHOLD steps may now be complete
    try {
      await this.stepCompletionService.evaluateStepCompletion(
        submission.solution,
        entityManager,
      );
    } catch (err) {
      this.logger.error(
        'Error evaluating step completion after grading error',
        stackOf(err),
      );
    }
  }

  /**
   * Close the run of a job that was skipped as stale, if it is still QUEUED. Runs that
   * already finished, or that another job took over, are left as they are.
   */
  private async closeSkippedRun(runId: number, detail: string) {
    try {
      await this.entityManager.fork().nativeUpdate(
        GradingRun,
        { id: runId, status: GradingStatusEnum.QUEUED },
        {
          status: GradingStatusEnum.ERROR,
          finishedAt: new Date(),
          errorReason:
            'This run was skipped because its submission had moved on',
          errorDetail: detail,
        },
      );
    } catch (err) {
      this.logger.error(`Failed to close skipped run ${runId}`, stackOf(err));
    }
  }

  private async applyErrorIfUnfinished(
    submissionId: number,
    reason: string,
    detail: string,
  ) {
    try {
      const em = this.entityManager.fork();
      const submission = await em.findOne(Submission, {
        id: submissionId,
        status: {
          $in: [GradingStatusEnum.QUEUED, GradingStatusEnum.RUNNING],
        },
      });
      if (submission) {
        await this.applyError(submissionId, reason, em, { detail });
      }
    } catch (err) {
      this.logger.error(
        `Failed to mark submission ${submissionId} as errored`,
        stackOf(err),
      );
    }
  }
}
