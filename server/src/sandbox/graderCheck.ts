import { randomUUID } from 'crypto';
import type { ResolvedGraderConfig } from '../grader-configs/graderConfigStore';
import type { RunImage } from '../submissions/dockerRunner';
import type { CheckCodeResult } from '../submissions/graderCheckScript';
import {
  GradingError,
  toGradingErrorReason,
} from '../submissions/gradingError';
import { GradingPair } from '../submissions/gradingPair';
import type { JobFiles } from '../submissions/prepareWorkspace';
import { runInContainer } from '../submissions/runGrader';

export interface SharedCodeResult extends Pick<
  CheckCodeResult,
  'notCovered' | 'notCoveredCount'
> {
  /** For the teacher; null when nothing was found. */
  problem: string | null;
}

/** Whether the grader's container gets anything of the student's. */
export function sharesFiles(
  config: Pick<ResolvedGraderConfig, 'shareSubmission'>,
  files: Pick<JobFiles, 'hasTextAnswer'>,
): boolean {
  return !!config.shareSubmission || files.hasTextAnswer;
}

/**
 * The second part of the grader check: run the grader again on the same sample, with code
 * added to its source files that leaves a marker file where it runs, and look for the marker
 * in the grader's container. The score doesn't count, since the added code may change it.
 */
export async function findSharedCode(input: {
  config: ResolvedGraderConfig;
  files: JobFiles;
  graderImage: RunImage;
  studentImage: RunImage;
  label: string;
}): Promise<SharedCodeResult> {
  const config = { ...input.config, recordActivity: false };
  const marker = `/tmp/stepladder-check-${randomUUID()}`;
  const pair = await GradingPair.start({ ...input, config });
  try {
    await pair.prepare();
    const { changed, notCovered, notCoveredCount } =
      await pair.grader.addCheckCode(marker);
    const found = { notCovered, notCoveredCount };
    if (changed === 0) return { ...found, problem: null };
    await pair.student.addCheckCode(marker);

    let failure: GradingError | null = null;
    try {
      await runInContainer(pair.grader, {
        config,
        outcome: {},
        label: input.label,
        stopLeftovers: true,
      });
    } catch (err) {
      if (!(err instanceof GradingError)) throw err;
      failure = err;
    }
    // A grader that ran out of time was stopped with its container
    const ran =
      (await pair.grader.isRunning()) && (await pair.grader.pathExists(marker));
    // COPY-AUDIT: claude-opus
    const problem = ran
      ? 'The grader ran the student’s code in its own container. Run it with the submission command instead.'
      : failure
        ? `The grader failed after test code was added to the sample’s source files: ${toGradingErrorReason(failure)}`
        : null;
    return { ...found, problem };
  } finally {
    await pair.remove();
  }
}
