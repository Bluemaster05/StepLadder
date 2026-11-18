import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { EntityManager, wrap } from '@mikro-orm/postgresql';
import { DelayedError, Job, Worker } from 'bullmq';
import { promises as fs } from 'fs';
import * as os from 'os';
import {
  getQueuePrefix,
  getRedisConnection,
} from '../submissions/redisConnection';
import { GradingStatusEnum } from '../submissions/enums/gradingStatus.enum';
import { GradingRunPhaseEnum } from '../grading-runs/enums/gradingRunPhase.enum';
import {
  GradingError,
  toGradingErrorReason,
} from '../submissions/gradingError';
import {
  prepareJobFiles,
  type JobFiles,
} from '../submissions/prepareWorkspace';
import { cleanupWorkspace } from '../submissions/cleanupWorkspace';
import {
  errorDetailOf,
  runGrader,
  type RunOutcome,
} from '../submissions/runGrader';
import { sanitizeFeedbackHtml } from '../common/functions/sanitizeHtml';
import { getPlatformSettings } from '../grader-configs/graderConfigStore';
import { GraderImageBuilder } from '../grader-images/graderImageBuilder';
import { getLabRunDir } from '../common/functions/storagePaths';
import { LabRun } from '../labs/entities/lab-run.entity';
import { LabRunQueueService } from '../labs/lab-run-queue.service';
import {
  LAB_RUNS_QUEUE,
  type LabRunJobData,
} from '../labs/types/LabRunJobData';
import { LogSourceEnum } from '../logging/enums/logSource.enum';
import { type LogContext, runWithLogContext } from '../logging/logContext';
import { stackOf } from '../logging/stackOf';
import {
  checkpointPath,
  MAX_CHECKPOINT_BYTES,
  type CheckpointName,
  type CheckpointRecord,
} from '../labs/checkpoints';
import type { GradingContainer } from '../submissions/dockerRunner';
import {
  labActivityLog,
  labGraderZip,
  labJobDir,
  resolveLabConfig,
  sampleAnswer,
} from './labRunner';

const WORKER_ID = `${os.hostname()}:${process.pid}`;
// A run whose grader image is still building checks again this often
const IMAGE_WAIT_POLL_MS = 5_000;
const IMAGE_WAIT_MARGIN_SECONDS = 600;
// Each sample keeps this many of its newest runs
export const RUNS_KEPT_PER_SAMPLE = 20;
// Runs queued this recently may not have their job yet
const ORPHAN_GRACE_MS = 60_000;

/**
 * Runs playground jobs from the lab-runs queue in the sandbox process. Each run grades one
 * sample with its lab's current settings and grader, exactly as a student's submission
 * would be graded, and records what happened on the LabRun.
 */
@Injectable()
export class LabRunWorker
  implements OnModuleInit, OnApplicationBootstrap, OnModuleDestroy
{
  private worker?: Worker<LabRunJobData>;
  private readonly logger = new Logger(LabRunWorker.name);

  constructor(
    private readonly entityManager: EntityManager,
    private readonly imageBuilder: GraderImageBuilder,
    private readonly queue: LabRunQueueService,
  ) {}

  onModuleInit() {
    const concurrency = Math.max(
      1,
      Number(process.env.SANDBOX_CONCURRENCY ?? 2) || 2,
    );
    this.worker = new Worker<LabRunJobData>(
      LAB_RUNS_QUEUE,
      async (job, token) =>
        runWithLogContext(logContextOf(job), () => this.process(job, token)),
      {
        connection: getRedisConnection(),
        prefix: getQueuePrefix(),
        concurrency,
      },
    );
    this.worker.on('error', (err) =>
      this.logger.error('Lab run worker error', stackOf(err)),
    );
    this.worker.on('failed', (job, err) => {
      if (!job) return;
      this.logger.error(`Lab run job ${job.id} failed`, stackOf(err));
      void this.closeUnfinished(job.data.runId, errorDetailOf(err));
    });
  }

  async onApplicationBootstrap() {
    try {
      await this.recoverOrphanedRuns();
    } catch (err) {
      this.logger.error('Failed to recover orphaned lab runs', stackOf(err));
    }
  }

  async onModuleDestroy() {
    await this.worker?.close();
  }

  /** Runs left waiting or running with no job will never finish; close them. */
  private async recoverOrphanedRuns() {
    const em = this.entityManager.fork();
    const unfinished = await em.find(LabRun, {
      status: { $in: [GradingStatusEnum.QUEUED, GradingStatusEnum.RUNNING] },
      queuedAt: { $lt: new Date(Date.now() - ORPHAN_GRACE_MS) },
    });
    if (unfinished.length === 0) return;
    const jobs = await this.queue.queue.getJobs([
      'active',
      'waiting',
      'delayed',
      'prioritized',
      'paused',
    ]);
    const queued = new Set(
      jobs.filter((j) => j?.data).map((j) => j.data.runId),
    );
    for (const run of unfinished) {
      if (!queued.has(run.id)) {
        wrap(run).assign({
          status: GradingStatusEnum.ERROR,
          finishedAt: new Date(),
          errorReason: 'The run was interrupted before it finished',
          errorDetail: 'No job for this run was left in the queue.',
        });
      }
    }
    await em.flush();
  }

  async process(job: Job<LabRunJobData>, token?: string): Promise<void> {
    const em = this.entityManager.fork();
    const run = await em.findOne(
      LabRun,
      { id: job.data.runId },
      { populate: ['lab', 'sample'] },
    );
    if (
      !run ||
      (run.status !== GradingStatusEnum.QUEUED &&
        run.status !== GradingStatusEnum.RUNNING)
    ) {
      this.logger.warn(`Lab run ${job.data.runId} is gone or done; skipping`);
      return;
    }
    const { lab, sample } = run;
    const graderFileName = lab.graderFileName;
    const config = await resolveLabConfig(em, lab);

    if (graderFileName && (await this.waitForImage(em, job, run, token))) {
      throw new DelayedError();
    }

    wrap(run).assign({
      status: GradingStatusEnum.RUNNING,
      startedAt: new Date(),
      workerId: WORKER_ID,
      configSnapshot: config,
      graderFileName,
      phase: GradingRunPhaseEnum.SETUP,
    });
    await em.flush();

    const jobDir = labJobDir(run.id);
    const outcome: RunOutcome = { phase: GradingRunPhaseEnum.SETUP };
    const checkpoints: CheckpointRecord[] = [];
    try {
      if (!graderFileName) {
        throw new GradingError('The lab has no grader zip');
      }
      const runImage = await this.imageBuilder.imageForRun(
        em,
        config,
        graderFileName,
      );
      wrap(run).assign({ imageTag: runImage.tag, imageBuild: runImage.build });
      outcome.phase = GradingRunPhaseEnum.PREPARE;
      run.phase = GradingRunPhaseEnum.PREPARE;
      await em.flush();

      let files: JobFiles;
      try {
        files = await prepareJobFiles({
          jobDir,
          graderZip: labGraderZip(graderFileName),
          answer: sampleAnswer(sample, lab.id),
          totalPoints: lab.totalPoints,
          config,
        });
      } catch (err) {
        throw new GradingError(
          'Could not prepare the workspace (the sample or grader file is missing or unreadable)',
          { cause: err },
        );
      }

      const parsed = await runGrader({
        config,
        runImage,
        files,
        outcome,
        activityLog: labActivityLog(run.id),
        label: `lab run ${run.id}`,
        hooks: {
          afterPrepare: (container) =>
            this.saveCheckpoint(container, run, 'before', checkpoints),
          afterRun: (container) =>
            this.saveCheckpoint(container, run, 'after', checkpoints),
        },
      });
      this.record(run, outcome);
      wrap(run).assign({
        status: GradingStatusEnum.GRADED,
        score: parsed.score,
        feedbackHtml: sanitizeFeedbackHtml(parsed.feedbackHtml),
        errorReason: null,
        errorDetail: null,
      });
    } catch (err) {
      this.record(run, outcome);
      wrap(run).assign({
        status: GradingStatusEnum.ERROR,
        errorReason: toGradingErrorReason(err),
        errorDetail: errorDetailOf(err),
      });
      if (!(err instanceof GradingError)) {
        this.logger.error(`Lab run ${run.id} failed`, stackOf(err));
      }
    } finally {
      await em.flush();
      await cleanupWorkspace(jobDir);
    }
    await this.pruneOldRuns(em, sample.id);
  }

  /** Save a tar of the workspace. Best effort: a failure here never fails the run. */
  private async saveCheckpoint(
    container: GradingContainer,
    run: LabRun,
    name: CheckpointName,
    into: CheckpointRecord[],
  ) {
    const destination = checkpointPath(run.id, name);
    await fs.mkdir(getLabRunDir(run.id), { recursive: true });
    const saved = await container.saveWorkspaceTar(
      destination,
      MAX_CHECKPOINT_BYTES,
    );
    if (!saved.ok) {
      await fs.rm(destination, { force: true });
      this.logger.warn(`Lab run ${run.id}: the ${name} checkpoint failed`);
      return;
    }
    into.push({ name, bytes: saved.bytes, truncated: saved.truncated });
    run.checkpoints = [...into];
  }

  private record(run: LabRun, outcome: RunOutcome) {
    wrap(run).assign({
      phase: outcome.phase ?? null,
      exitCode: outcome.exitCode ?? null,
      timedOut: outcome.timedOut ?? false,
      stdout: outcome.stdout ?? null,
      stderr: outcome.stderr ?? null,
      stdoutTruncated: outcome.stdoutTruncated ?? false,
      stderrTruncated: outcome.stderrTruncated ?? false,
      rawOutput: outcome.rawOutput ?? null,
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

  /**
   * True when the job was delayed to wait for its grader image, built on the grader-images
   * queue by the grading worker. Gives up waiting after the platform's build limit plus a
   * margin, and lets the run build it itself.
   */
  private async waitForImage(
    em: EntityManager,
    job: Job<LabRunJobData>,
    run: LabRun,
    token: string | undefined,
  ): Promise<boolean> {
    if (!token || !run.lab.graderFileName) return false;
    let pending: boolean;
    try {
      pending = await this.imageBuilder.isImagePending(
        em,
        await resolveLabConfig(em, run.lab),
        run.lab.graderFileName,
      );
    } catch {
      return false;
    }
    if (!pending) return false;

    const waitingSince = job.data.imageWaitSince ?? Date.now();
    const { maxBuildSeconds } = await getPlatformSettings(em);
    if (
      Date.now() - waitingSince >
      (maxBuildSeconds + IMAGE_WAIT_MARGIN_SECONDS) * 1000
    ) {
      return false;
    }
    if (run.phase !== GradingRunPhaseEnum.SETUP) {
      // Shows the teacher the image is building while the run waits
      run.phase = GradingRunPhaseEnum.SETUP;
      await em.flush();
    }
    if (job.data.imageWaitSince === undefined) {
      await job.updateData({ ...job.data, imageWaitSince: waitingSince });
    }
    await job.moveToDelayed(Date.now() + IMAGE_WAIT_POLL_MS, token);
    return true;
  }

  /** Keep each sample's newest runs; delete older ones and their files. */
  private async pruneOldRuns(em: EntityManager, sampleId: number) {
    try {
      const old = await em.find(
        LabRun,
        {
          sample: sampleId,
          status: { $in: [GradingStatusEnum.GRADED, GradingStatusEnum.ERROR] },
        },
        {
          orderBy: { queuedAt: 'desc', id: 'desc' },
          offset: RUNS_KEPT_PER_SAMPLE,
          fields: ['id'],
        },
      );
      if (old.length === 0) return;
      const ids = old.map((run) => run.id);
      await em.nativeDelete(LabRun, { id: { $in: ids } });
      await Promise.all(
        ids.map((id) =>
          fs.rm(getLabRunDir(id), { recursive: true, force: true }),
        ),
      );
    } catch (err) {
      this.logger.error(
        `Failed to prune old runs of sample ${sampleId}`,
        stackOf(err),
      );
    }
  }

  private async closeUnfinished(runId: number, detail: string) {
    try {
      await this.entityManager.fork().nativeUpdate(
        LabRun,
        {
          id: runId,
          status: {
            $in: [GradingStatusEnum.QUEUED, GradingStatusEnum.RUNNING],
          },
        },
        {
          status: GradingStatusEnum.ERROR,
          finishedAt: new Date(),
          errorReason: 'The run failed before it could finish',
          errorDetail: detail,
        },
      );
    } catch (err) {
      this.logger.error(`Failed to close lab run ${runId}`, stackOf(err));
    }
  }
}

function logContextOf(job: Job<LabRunJobData>): LogContext {
  return {
    source: LogSourceEnum.SANDBOX,
    requestId: job.data.requestId,
    errorCount: 0,
    warnCount: 0,
  };
}
