import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { DelayedError, Job, Worker } from 'bullmq';
import { GradingJobData } from './types/GradingJobData';
import { EntityManager, LockMode, wrap } from '@mikro-orm/postgresql';
import { removeOldJobFiles } from './jobTempCleanup';
import { getJobDir, type JobFiles, prepareWorkspace } from './prepareWorkspace';
import { getQueuePrefix, getRedisConnection } from './redisConnection';
import { cleanupWorkspace } from './cleanupWorkspace';
import { waitForDatabase } from './waitForDatabase';
import { Submission } from './entities/submission.entity';
import { removeStoppedContainers, warmGraderImages } from './dockerRunner';
import { removeUnusedGradingVolumes } from './gradingPair';
import { removeOrphanedActivityLogs } from './activityLogFiles';
import { getActivityLogsDir } from '../common/functions/storagePaths';
import * as os from 'os';
import { storable } from '../common/validation/storableInput';
import { errorDetailOf, runGrader, type RunOutcome } from './runGrader';
import { StepCompletionService } from './step-completion.service';
import { EventNotificationsService } from '../notifications/event-notifications.service';
import { NotificationsService } from '../notifications/notifications.service';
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
import { StepGraderStateEnum } from '../grader-configs/enums/stepGraderState.enum';
import { canGrade, stepGraderState } from '../grader-configs/graderCheck';
import {
  getPlatformSettings,
  getSystemDefaultConfig,
  resolveConfigForStep,
} from '../grader-configs/graderConfigStore';
import { DEFAULT_PLATFORM_LIMITS } from '../grader-configs/graderConfigDefaults';
import {
  clampConcurrency,
  subscribeConcurrencyUpdates,
  type ConcurrencySubscription,
} from '../grader-configs/concurrencySync';
import {
  currentLogContext,
  type LogContext,
  runWithLogContext,
} from '../logging/logContext';
import { LogSourceEnum } from '../logging/enums/logSource.enum';
import { stackOf } from '../logging/stackOf';
import { isDatabaseUnavailable } from '../common/functions/isUnavailable';
import { sanitizeFeedbackHtml } from '../common/functions/sanitizeHtml';
import {
  GraderImageBuilder,
  studentImageOf,
} from '../grader-images/graderImageBuilder';
import { endHold, holdAttempt } from './attemptHold';
import { gradingFileSha256 } from '../grader-images/graderImageRows';
import { SimilarityQueueService } from '../similarity/similarity-queue.service';

// Skip submissions queued this recently: create() saves the submission just before adding its job
const ORPHAN_GRACE_MS = 60_000;
// How often to look for submissions whose job is gone while the worker keeps running
const ORPHAN_CHECK_MS = 5 * 60_000;
// How often to look for stopped grading and playground containers that weren't removed
const CONTAINER_CLEANUP_MS = 10 * 60_000;
const WORKER_ID = `${os.hostname()}:${process.pid}`;
// A job whose grader image is still building checks again this often
const IMAGE_WAIT_POLL_MS = 15_000;
// A job whose step needs a new grader check looks for one this often
const CHECK_WAIT_POLL_MS = 60_000;
// Extra wait on top of the platform build limit before the run builds the image itself
const IMAGE_WAIT_MARGIN_SECONDS = 600;
// Periodic DB check so concurrency stays in sync even if a Redis pub/sub message is missed
const CONCURRENCY_POLL_MS = 60_000;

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

@Injectable()
export class GradingWorker
  implements OnModuleInit, OnApplicationBootstrap, OnModuleDestroy
{
  private worker?: Worker<GradingJobData>;
  private concurrencySub?: ConcurrencySubscription;
  private concurrencyTimer?: NodeJS.Timeout;
  private orphanTimer?: NodeJS.Timeout;
  private containerTimer?: NodeJS.Timeout;
  private readonly logger = new Logger(GradingWorker.name);

  constructor(
    private readonly entityManager: EntityManager,
    private readonly stepCompletionService: StepCompletionService,
    private readonly gradingQueueService: GradingQueueService,
    private readonly imageBuilder: GraderImageBuilder,
    private readonly notificationsService: NotificationsService,
    private readonly similarityQueue: SimilarityQueueService,
    private readonly eventNotifications: EventNotificationsService,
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
    void removeOldJobFiles().catch((err: unknown) =>
      this.logger.error('Failed to clean up old job files', stackOf(err)),
    );
    void this.cleanUpContainers();
    this.containerTimer = setInterval(
      () => void this.cleanUpContainers(),
      CONTAINER_CLEANUP_MS,
    );
    this.containerTimer.unref();
    await this.recoverOrphanedSubmissions();
    this.orphanTimer = setInterval(
      () => void this.recoverOrphanedSubmissions(),
      ORPHAN_CHECK_MS,
    );
    this.orphanTimer.unref();
    await this.syncConcurrency();
    this.concurrencySub = subscribeConcurrencyUpdates(
      ({ gradingConcurrency }) => this.applyConcurrency(gradingConcurrency),
    );
    this.concurrencyTimer = setInterval(
      () => void this.syncConcurrency(),
      CONCURRENCY_POLL_MS,
    );
    this.concurrencyTimer.unref();
  }

  private async cleanUpContainers() {
    try {
      const removed = await removeStoppedContainers();
      if (removed > 0) {
        this.logger.log(`Removed ${removed} leftover container(s)`);
      }
      const volumes = await removeUnusedGradingVolumes();
      if (volumes > 0) {
        this.logger.log(`Removed ${volumes} leftover volume(s)`);
      }
    } catch (err) {
      this.logger.error('Failed to clean up old containers', stackOf(err));
    }
  }

  private applyConcurrency(next: number) {
    if (!this.worker) return;
    const clamped = clampConcurrency(
      next,
      DEFAULT_PLATFORM_LIMITS.gradingConcurrency,
    );
    if (this.worker.concurrency !== clamped) {
      this.worker.concurrency = clamped;
      this.logger.log(`Grading worker concurrency set to ${clamped}`);
    }
  }

  private async syncConcurrency() {
    try {
      const settings = await getPlatformSettings(this.entityManager.fork());
      this.applyConcurrency(settings.gradingConcurrency);
    } catch (err) {
      this.logger.warn(
        `Could not read grading concurrency from settings: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /**
   * Submissions left QUEUED or RUNNING with no job in the queue will never finish on their
   * own (the job was removed, Redis was flushed, ...). Mark them ERROR so teachers can
   * re-run or grade them. Jobs that stalled when the process died are still in the queue,
   * and BullMQ retries those itself.
   */
  async recoverOrphanedSubmissions() {
    try {
      await this.closeOrphanedSubmissions();
    } catch (err) {
      this.logger.error(
        'Failed to recover orphaned grading submissions',
        stackOf(err),
      );
    }
  }

  private async closeOrphanedSubmissions() {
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
      if (queuedIds.has(submission.id)) continue;
      // Its job may have finished between the two lookups
      await em.refresh(submission);
      if (
        submission.status === GradingStatusEnum.QUEUED ||
        submission.status === GradingStatusEnum.RUNNING
      ) {
        this.logger.warn(
          `Submission ${submission.id} was ${submission.status} with no grading job; marking it as errored`,
        );
        await this.applyError(
          submission.id,
          'Grading was interrupted before it finished',
          em,
          {
            detail:
              'No job for this run was left in the queue (the job was removed or Redis was cleared).',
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
          runWithLogContext(jobLogContext(job), () =>
            waitForDatabase(job, token, async () => {
              const { type, content, submissionId } = job.data;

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

              // The step's grader as it is now: a replaced one is deleted, and a delayed
              // submission can wait for days
              const instructorCodeName =
                submission.solution.step.gradingFileName ??
                job.data.instructorCodeName;

              const graderState = await this.graderState(
                em,
                submission,
                instructorCodeName,
              );
              if (!canGrade(graderState)) {
                await this.waitForCheck(em, job, submission, token);
                throw new DelayedError();
              }
              const isolated = graderState === StepGraderStateEnum.READY;

              // A setup or grader image that still needs building is built on the
              // grader-images queue; this job waits for it rather than building it here,
              // which would hold the only grading slot for the whole build
              if (
                await this.waitForImage(
                  em,
                  job,
                  submission,
                  instructorCodeName,
                  token,
                )
              ) {
                throw new DelayedError();
              }

              const run = await em.transactional(async (em) => {
                // Staff may have graded it by hand since it was read
                if (await this.isGraded(em, submission)) {
                  throw new StaleGradingJobError(
                    `Submission ${submissionId} was graded before its run started; skipping it`,
                  );
                }
                const run = await this.startRun(
                  em,
                  job,
                  submission,
                  instructorCodeName,
                );
                endHold(submission);
                wrap(submission).assign({
                  status: GradingStatusEnum.RUNNING,
                  gradingStartedAt: run.startedAt,
                  gradingFinishedAt: null,
                  gradingError: null,
                });
                await em.flush();
                return run;
              });
              // A retry after a crash records into a new run
              const logContext = currentLogContext();
              if (logContext) logContext.gradingRunId = run.id;

              const totalPoints = submission.solution.step.points;
              const jobDir = getJobDir(submissionId, run.id);
              const outcome: RunOutcome = {
                phase: GradingRunPhaseEnum.PREPARE,
              };

              try {
                // The step's config as it is now, so a re-run picks up config fixes
                const config = await resolveConfigForStep(
                  em,
                  submission.solution.step.id,
                );
                wrap(run).assign({
                  configSnapshot: config,
                  image: config.image,
                  isolated,
                });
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
                const studentImage = isolated
                  ? studentImageOf(
                      await this.imageBuilder.layerImages(
                        em,
                        config,
                        instructorCodeName,
                      ),
                    )
                  : undefined;
                outcome.phase = GradingRunPhaseEnum.PREPARE;

                let files: JobFiles;
                try {
                  files = await prepareWorkspace({
                    submissionId,
                    runId: run.id,
                    type,
                    content,
                    graderFileName: instructorCodeName,
                    totalPoints,
                    config,
                    isolated,
                  });
                } catch (err) {
                  throw new GradingError(
                    'Could not prepare the grading workspace (the submission or grading file is missing or unreadable)',
                    { cause: err },
                  );
                }

                const parsed = await runGrader({
                  config,
                  runImage,
                  studentImage,
                  files,
                  outcome,
                  activityLog: {
                    dir: getActivityLogsDir(),
                    fileName: `run-${run.id}.log.gz`,
                  },
                  label: `run ${run.id}`,
                });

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
                // Graded again once the database is back
                if (isDatabaseUnavailable(err)) throw err;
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
                await cleanupWorkspace(jobDir);
              }
            }),
          ),
        {
          connection: getRedisConnection(),
          prefix: getQueuePrefix(),
          concurrency: DEFAULT_PLATFORM_LIMITS.gradingConcurrency,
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
    clearInterval(this.orphanTimer);
    if (this.concurrencyTimer) {
      clearInterval(this.concurrencyTimer);
      this.concurrencyTimer = undefined;
    }
    if (this.concurrencySub) {
      await this.concurrencySub.close();
      this.concurrencySub = undefined;
    }
    if (this.worker) {
      await this.worker.close();
    }
  }

  /** Whether, and in how many containers, the submission is graded, or has to wait. */
  private async graderState(
    em: EntityManager,
    submission: Submission,
    instructorCodeName: string,
  ): Promise<StepGraderStateEnum> {
    const { step } = submission.solution;
    // The run's config comes from the same loaded rows, so it is the one compared here
    await em.populate(step, ['graderConfig']);
    return stepGraderState(
      step,
      step.graderConfig ?? (await getSystemDefaultConfig(em)),
      await getPlatformSettings(em),
      () => gradingFileSha256(instructorCodeName),
    );
  }

  /**
   * Put the job off until the step's grader has passed the check. It only runs in one
   * container, where the student could change their score, if the teacher chose that. It never
   * fails: staff can still grade it by hand.
   */
  private async waitForCheck(
    em: EntityManager,
    job: Job<GradingJobData>,
    submission: Submission,
    token: string | undefined,
  ): Promise<void> {
    if (job.data.checkWaitSince === undefined) {
      await this.hold(em, job, submission);
      this.logger.warn(
        `Submission ${submission.id} waits: the grader of step ${submission.solution.step.id} has not passed the grader check`,
      );
      await job.updateData({ ...job.data, checkWaitSince: Date.now() });
      await this.eventNotifications.notifyGradingHeld(submission.id);
    }
    await job.moveToDelayed(Date.now() + CHECK_WAIT_POLL_MS, token);
  }

  /** Mark the submission as waiting. A re-run's attempt was used when it was first graded. */
  private async hold(
    em: EntityManager,
    job: Job<GradingJobData>,
    submission: Submission,
  ): Promise<void> {
    await em.transactional(async (em) => {
      // Staff may have graded it by hand since it was read
      if (await this.isGraded(em, submission)) {
        throw new StaleGradingJobError(
          `Submission ${submission.id} was graded while it waited; skipping it`,
        );
      }
      const run = job.data.runId
        ? await em.findOne(GradingRun, {
            id: job.data.runId,
            submission: submission.id,
          })
        : null;
      if (run?.trigger !== GradingRunTriggerEnum.REGRADE) {
        holdAttempt(submission);
      }
      // A worker that stopped mid-run left it RUNNING
      submission.status = GradingStatusEnum.QUEUED;
      await em.flush();
    });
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
    instructorCodeName: string,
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
        instructorCodeName,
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
    instructorCodeName: string,
  ): Promise<GradingRun> {
    const { runId } = job.data;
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

  /** Whether the submission has a grade, read again under a lock held until the transaction ends. */
  private async isGraded(
    em: EntityManager,
    submission: Submission,
  ): Promise<boolean> {
    await em.refresh(submission, { lockMode: LockMode.PESSIMISTIC_WRITE });
    return submission.status === GradingStatusEnum.GRADED;
  }

  /**
   * Whether a run's result is no longer wanted: staff graded the submission by hand while it
   * ran, and may have asked for another run since. Locks like isGraded.
   */
  private async isSuperseded(
    em: EntityManager,
    submission: Submission,
    run: GradingRun | undefined,
  ): Promise<boolean> {
    if (await this.isGraded(em, submission)) return true;
    if (!run) return false;
    const latest = await em.findOne(
      GradingRun,
      { submission: submission.id },
      { orderBy: { runNumber: 'desc' } },
    );
    return latest !== null && latest.id !== run.id;
  }

  /** Save what the run found, whether it succeeded or failed. */
  private recordOutcome(run: GradingRun, found: RunOutcome) {
    // Programs can print anything, and one NUL would fail the save and lose the grade
    const outcome = storable(found);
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
    const feedback = storable(sanitizeFeedbackHtml(feedbackHtml));
    const isApplied = await entityManager.transactional(async (em) => {
      const superseded = await this.isSuperseded(em, submission, record?.run);
      if (!superseded) {
        wrap(submission).assign({
          grade: score,
          feedback_html: feedback,
          status: GradingStatusEnum.GRADED,
          gradedBy: null,
          gradingError: null,
          gradingFinishedAt: new Date(),
        });
      }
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
      await em.flush();
      return !superseded;
    });
    if (!isApplied) return;
    // Another attempt may count now, and that is the one compared
    this.similarityQueue.queueScan(submission.solution.step.id);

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
    const { step, user } = submission.solution;
    await this.notificationsService.notifyAssignmentGraded(
      step.assignment.id,
      user.id,
    );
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
    const isApplied = await entityManager.transactional(async (em) => {
      const superseded = await this.isSuperseded(em, submission, record.run);
      if (!superseded) {
        wrap(submission).assign({
          grade: null,
          feedback_html: '',
          status: GradingStatusEnum.ERROR,
          gradedBy: null,
          gradingError: reason,
          gradingFinishedAt: new Date(),
        });
        endHold(submission);
      }
      const run =
        record.run ??
        (await em.findOne(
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
          errorDetail: storable(record.detail ?? null),
        });
      }
      await em.flush();
      return !superseded;
    });
    if (!isApplied) return;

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
    await this.eventNotifications.notifyGradingFailed(submissionId);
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
