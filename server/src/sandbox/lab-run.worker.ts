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
import { GradingError } from '../submissions/gradingError';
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
import { getPlatformSettings } from '../grader-configs/graderConfigStore';
import { DEFAULT_PLATFORM_LIMITS } from '../grader-configs/graderConfigDefaults';
import {
  clampConcurrency,
  subscribeConcurrencyUpdates,
  type ConcurrencySubscription,
} from '../grader-configs/concurrencySync';
import {
  GraderImageBuilder,
  studentImageOf,
} from '../grader-images/graderImageBuilder';
import { gradingFileSha256 } from '../grader-images/graderImageRows';
import {
  graderFingerprint,
  type GraderCheck,
} from '../grader-configs/graderCheck';
import { getLabRunDir } from '../common/functions/storagePaths';
import { closeLiveOutput, LiveOutputPublisher } from '../labs/liveOutput';
import { Lab } from '../labs/entities/lab.entity';
import { LabRun } from '../labs/entities/lab-run.entity';
import { LabRunQueueService } from '../labs/lab-run-queue.service';
import {
  LAB_RUNS_QUEUE,
  type LabRunJobData,
} from '../labs/types/LabRunJobData';
import { LogSourceEnum } from '../logging/enums/logSource.enum';
import { type LogContext, runWithLogContext } from '../logging/logContext';
import { stackOf } from '../logging/stackOf';
import { waitForDatabase } from '../submissions/waitForDatabase';
import { SandboxSession } from '../labs/entities/sandbox-session.entity';
import { SandboxSessionStatusEnum } from '../labs/enums/sandboxSession.enum';
import {
  type CheckpointName,
  type CheckpointRecord,
} from '../labs/checkpoints';
import type { GradingContainer } from '../submissions/dockerRunner';
import { findSharedCode, sharesFiles } from './graderCheck';
import {
  finishLabRun,
  saveLabCheckpoint,
  labActivityLog,
  labGraderZip,
  labJobDir,
  removeLabGraderIfUnused,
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
// How often to look for runs whose job is gone while the sandbox keeps running
const ORPHAN_CHECK_MS = 5 * 60_000;
// Periodic DB check so concurrency stays in sync even if a Redis pub/sub message is missed
const CONCURRENCY_POLL_MS = 60_000;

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
  private concurrencySub?: ConcurrencySubscription;
  private concurrencyTimer?: NodeJS.Timeout;
  private orphanTimer?: NodeJS.Timeout;
  private readonly logger = new Logger(LabRunWorker.name);

  constructor(
    private readonly entityManager: EntityManager,
    private readonly imageBuilder: GraderImageBuilder,
    private readonly queue: LabRunQueueService,
  ) {}

  onModuleInit() {
    this.worker = new Worker<LabRunJobData>(
      LAB_RUNS_QUEUE,
      async (job, token) =>
        runWithLogContext(logContextOf(job), () =>
          waitForDatabase(job, token, () => this.process(job, token)),
        ),
      {
        connection: getRedisConnection(),
        prefix: getQueuePrefix(),
        concurrency: DEFAULT_PLATFORM_LIMITS.sandboxConcurrency,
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
    await this.recoverOrphanedRuns();
    this.orphanTimer = setInterval(
      () => void this.recoverOrphanedRuns(),
      ORPHAN_CHECK_MS,
    );
    this.orphanTimer.unref();
    await this.syncConcurrency();
    this.concurrencySub = subscribeConcurrencyUpdates(
      ({ sandboxConcurrency }) => this.applyConcurrency(sandboxConcurrency),
    );
    this.concurrencyTimer = setInterval(
      () => void this.syncConcurrency(),
      CONCURRENCY_POLL_MS,
    );
    this.concurrencyTimer.unref();
  }

  private applyConcurrency(next: number) {
    if (!this.worker) return;
    const clamped = clampConcurrency(
      next,
      DEFAULT_PLATFORM_LIMITS.sandboxConcurrency,
    );
    if (this.worker.concurrency !== clamped) {
      this.worker.concurrency = clamped;
      this.logger.log(`Lab run worker concurrency set to ${clamped}`);
    }
  }

  private async syncConcurrency() {
    try {
      const settings = await getPlatformSettings(this.entityManager.fork());
      this.applyConcurrency(settings.sandboxConcurrency);
    } catch (err) {
      this.logger.warn(
        `Could not read sandbox concurrency from settings: ${err instanceof Error ? err.message : String(err)}`,
      );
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
    await this.worker?.close();
    await closeLiveOutput();
  }

  /** Runs left waiting or running with no job will never finish; close them. */
  async recoverOrphanedRuns() {
    try {
      await this.closeOrphanedRuns();
    } catch (err) {
      this.logger.error('Failed to recover orphaned lab runs', stackOf(err));
    }
  }

  private async closeOrphanedRuns() {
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
    // Runs started from an open shell session never have a job
    const open = await em.find(
      SandboxSession,
      { status: { $ne: SandboxSessionStatusEnum.ENDED } },
      { fields: ['lastRun'] },
    );
    const inSession = new Set(open.map((session) => session.lastRun?.id));
    const orphans = unfinished
      .map((run) => run.id)
      .filter((id) => !queued.has(id) && !inSession.has(id));
    if (orphans.length === 0) return;
    await em.nativeUpdate(
      LabRun,
      {
        id: { $in: orphans },
        // Not ones that finished between the lookups above
        status: { $in: [GradingStatusEnum.QUEUED, GradingStatusEnum.RUNNING] },
      },
      {
        status: GradingStatusEnum.ERROR,
        finishedAt: new Date(),
        errorReason: 'The run was interrupted before it finished',
        errorDetail: 'No job for this run was left in the queue.',
      },
    );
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
    const check: Pick<
      GraderCheck,
      'problems' | 'notCovered' | 'notCoveredCount'
    > = { problems: [], notCovered: [], notCoveredCount: 0 };
    // The run page shows the grader's output while it runs
    const live = new LiveOutputPublisher(run.id);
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
      const studentImage = run.isolated
        ? studentImageOf(
            await this.imageBuilder.layerImages(em, config, graderFileName),
          )
        : undefined;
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
          isolated: run.isolated,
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
        studentImage,
        files,
        outcome,
        activityLog: labActivityLog(run.id),
        label: `lab run ${run.id}`,
        hooks: {
          afterPrepare: async (container) => {
            await this.saveCheckpoint(container, run, 'before', checkpoints);
            // Shows "Running the grader" while its output streams in
            run.phase = GradingRunPhaseEnum.RUN;
            await em.flush();
          },
          afterRun: (container) =>
            this.saveCheckpoint(container, run, 'after', checkpoints),
          onOutput: live.push,
        },
      });
      // COPY-AUDIT: claude-opus
      if (run.isCheck && studentImage) {
        // As in real grading, a score over the total counts as the total
        if (Math.min(parsed.score, lab.totalPoints) < lab.totalPoints - 1e-9) {
          check.problems.push(
            `The sample got ${parsed.score} of ${lab.totalPoints} points with the submission in its own container`,
          );
        } else if (sharesFiles(config, files)) {
          const { problem, ...notCovered } = await findSharedCode({
            config,
            files,
            graderImage: runImage,
            studentImage,
            label: `lab run ${run.id} (shared code)`,
          });
          Object.assign(check, notCovered);
          if (problem) check.problems.push(problem);
        }
      }
      finishLabRun(run, outcome, { ok: true, output: parsed });
    } catch (err) {
      finishLabRun(run, outcome, { ok: false, error: err });
      check.problems.push(run.errorReason ?? 'The check failed');
      if (!(err instanceof GradingError)) {
        this.logger.error(`Lab run ${run.id} failed`, stackOf(err));
      }
    } finally {
      if (run.isCheck && graderFileName) {
        // Before the run says it's done, so a page that sees it finds the result
        await this.saveCheck(em, run, graderFileName, check).catch(
          (err: unknown) =>
            this.logger.error(
              `Failed to save the grader check of run ${run.id}`,
              stackOf(err),
            ),
        );
      }
      await em.flush();
      // After the save, so a page told the run is done finds its saved output
      await live.finish();
      await cleanupWorkspace(jobDir);
      // The lab's grader may have been replaced while this run used the old one
      await removeLabGraderIfUnused(em, graderFileName).catch((err: unknown) =>
        this.logger.error(
          `Failed to delete grader ${graderFileName}`,
          stackOf(err),
        ),
      );
    }
    await this.pruneOldRuns(em, sample.id);
  }

  private async saveCheck(
    em: EntityManager,
    run: LabRun,
    graderFileName: string,
    found: Pick<GraderCheck, 'problems' | 'notCovered' | 'notCoveredCount'>,
  ) {
    const { lab, sample } = run;
    const graderSha256 = await gradingFileSha256(graderFileName);
    const graderCheck: GraderCheck = {
      ...found,
      passed: found.problems.length === 0,
      // As loaded when the run started: what was checked, whatever the lab has now
      fingerprint: graderFingerprint(
        graderSha256,
        lab.buildCommand,
        lab.settings,
      ),
      graderSha256,
      graderFileName,
      runId: run.id,
      sampleName: sample.name,
      checkedAt: new Date().toISOString(),
      confirmation: null,
    };
    // Not through the loaded lab, whose other columns the teacher may have changed since
    await em.fork().nativeUpdate(Lab, { id: lab.id }, { graderCheck });
  }

  private async saveCheckpoint(
    container: GradingContainer,
    run: LabRun,
    name: CheckpointName,
    into: CheckpointRecord[],
  ) {
    if (!(await saveLabCheckpoint(container, run, name, into))) {
      this.logger.warn(`Lab run ${run.id}: the ${name} checkpoint failed`);
    }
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
