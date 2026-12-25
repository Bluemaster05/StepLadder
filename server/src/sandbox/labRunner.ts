import { EntityManager } from '@mikro-orm/core';
import * as path from 'path';
import {
  getGradingFilesDir,
  getJobTempDir,
  getLabRunDir,
  getLabSamplesDir,
} from '../common/functions/storagePaths';
import {
  getPlatformSettings,
  resolveGraderConfig,
  type ResolvedGraderConfig,
} from '../grader-configs/graderConfigStore';
import { Lab } from '../labs/entities/lab.entity';
import { SandboxSession } from '../labs/entities/sandbox-session.entity';
import { SandboxSessionStatusEnum } from '../labs/enums/sandboxSession.enum';
import type { LabSample } from '../labs/entities/lab-sample.entity';
import { LabSampleKindEnum } from '../labs/enums/labSampleKind.enum';
import type { StudentAnswer } from '../submissions/prepareWorkspace';
import { promises as fs } from 'fs';
import { LabRun } from '../labs/entities/lab-run.entity';
import { GradingStatusEnum } from '../submissions/enums/gradingStatus.enum';
import { toGradingErrorReason } from '../submissions/gradingError';
import {
  errorDetailOf,
  type GraderOutput,
  type RunOutcome,
} from '../submissions/runGrader';
import { sanitizeFeedbackHtml } from '../common/functions/sanitizeHtml';
import type { GradingContainer } from '../submissions/dockerRunner';
import {
  checkpointPath,
  MAX_CHECKPOINT_BYTES,
  type CheckpointName,
  type CheckpointRecord,
} from '../labs/checkpoints';
import { storable } from '../common/validation/storableInput';

/** A lab's settings as a run uses them: platform caps applied, its build command added. */
export async function resolveLabConfig(
  em: EntityManager,
  lab: Lab,
): Promise<ResolvedGraderConfig> {
  return {
    ...resolveGraderConfig(
      {
        ...lab.settings,
        id: null,
        name: `Playground: ${lab.name}`,
        isSystemDefault: false,
      },
      await getPlatformSettings(em),
    ),
    buildCommand: lab.buildCommand?.trim() || null,
  };
}

/** The sample as the grader receives it. */
export function sampleAnswer(sample: LabSample, labId: number): StudentAnswer {
  if (sample.kind === LabSampleKindEnum.TEXT) {
    return { kind: 'text', content: sample.textContent ?? '' };
  }
  const hostPath = path.join(
    getLabSamplesDir(labId),
    path.basename(sample.fileName ?? ''),
  );
  return sample.kind === LabSampleKindEnum.ZIP
    ? { kind: 'zip', hostPath }
    : { kind: 'file', hostPath, name: sample.originalName ?? 'file' };
}

export function labGraderZip(graderFileName: string): string {
  return path.join(getGradingFilesDir(), path.basename(graderFileName));
}

/**
 * Delete a lab grader zip once nothing needs it: no lab has it, no run is using it, and no
 * open shell session was started with it (image builds read it from the grading folder).
 * Called whenever one of those lets go of it, so a replaced zip goes with the last user.
 */
export async function removeLabGraderIfUnused(
  em: EntityManager,
  graderFileName: string | null | undefined,
): Promise<void> {
  if (!graderFileName) return;
  const fork = em.fork();
  const [labs, runs, sessions] = await Promise.all([
    fork.count(Lab, { graderFileName }),
    fork.count(LabRun, {
      graderFileName,
      status: GradingStatusEnum.RUNNING,
    }),
    fork.count(SandboxSession, {
      graderFileName,
      status: { $ne: SandboxSessionStatusEnum.ENDED },
    }),
  ]);
  if (labs + runs + sessions > 0) return;
  await fs.rm(labGraderZip(graderFileName), { force: true });
}

/** A temp folder of the run's own for the grader's input files. */
export function labJobDir(runId: number): string {
  return path.join(getJobTempDir(), `lab-run-${runId}`);
}

export const LAB_ACTIVITY_LOG = 'activity.log.gz';

export function labActivityLog(runId: number) {
  return { dir: getLabRunDir(runId), fileName: LAB_ACTIVITY_LOG };
}

/** Record how a lab run ended: what it found, then its result or why it failed. */
export function finishLabRun(
  run: LabRun,
  found: RunOutcome,
  result: { ok: true; output: GraderOutput } | { ok: false; error: unknown },
) {
  // Programs can print anything, and one NUL would fail the save
  const outcome = storable(found);
  Object.assign(run, {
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
  if (result.ok) {
    Object.assign(run, {
      status: GradingStatusEnum.GRADED,
      score: result.output.score,
      feedbackHtml: storable(sanitizeFeedbackHtml(result.output.feedbackHtml)),
      errorReason: null,
      errorDetail: null,
    });
  } else {
    Object.assign(run, {
      status: GradingStatusEnum.ERROR,
      errorReason: toGradingErrorReason(result.error),
      errorDetail: storable(errorDetailOf(result.error)),
    });
  }
}

/**
 * Save a tar of the workspace as one of the run's checkpoints. False when it couldn't be
 * saved; a run never fails over a checkpoint.
 */
export async function saveLabCheckpoint(
  container: GradingContainer,
  run: LabRun,
  name: CheckpointName,
  into: CheckpointRecord[],
): Promise<boolean> {
  const destination = checkpointPath(run.id, name);
  await fs.mkdir(getLabRunDir(run.id), { recursive: true });
  const saved = await container.saveWorkspaceTar(
    destination,
    MAX_CHECKPOINT_BYTES,
  );
  if (!saved.ok) {
    await fs.rm(destination, { force: true });
    return false;
  }
  into.push({ name, bytes: saved.bytes, truncated: saved.truncated });
  run.checkpoints = [...into];
  return true;
}
