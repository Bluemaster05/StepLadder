import { createHash } from 'crypto';
import type { Step } from '../steps/entities/step.entity';
import {
  checkIsolation,
  type GraderSettings,
  type GraderSettingsLimits,
  normalizeGraderSettings,
  pickGraderSettings,
} from './graderConfigValues';
import { StepGraderStateEnum } from './enums/stepGraderState.enum';

/**
 * The result of a grader check (see sandbox/graderCheck.ts): whether a grader works with the
 * submission in a container of its own. Saved on the lab it ran in, and on every step that
 * lab's grader is then saved to. A pass means no known problem was found, not that there
 * is none.
 */
export interface GraderCheck {
  /** Of the grader and settings checked; see graderFingerprint. */
  fingerprint: string;
  graderSha256: string;
  /** The lab's upload that was checked. Every upload gets a new name. */
  graderFileName: string;
  passed: boolean;
  /** Why it failed, for the teacher. */
  problems: string[];
  /** Shared files the check can't add its code to, e.g. in other languages (the first few). */
  notCovered: string[];
  notCoveredCount: number;
  runId: number;
  sampleName: string;
  checkedAt: string;
  /** The teacher's word that the grader never runs the files the check doesn't cover. */
  confirmation: { userId: number; at: string } | null;
}

/**
 * Identifies a grader zip, build command and settings. A check only counts for a grader with
 * the same one, so changing any of them means checking again.
 */
export function graderFingerprint(
  graderSha256: string,
  buildCommand: string | null | undefined,
  settings: GraderSettings,
): string {
  const values = Object.entries(
    normalizeGraderSettings(pickGraderSettings(settings)),
  )
    // Settings that are off are left out, so adding one to the app doesn't undo every check
    .filter(([, value]) => value !== null && value !== false)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  return createHash('sha256')
    .update(
      JSON.stringify([graderSha256, buildCommand?.trim() || null, values]),
    )
    .digest('hex');
}

export function needsConfirmation(check: GraderCheck): boolean {
  return check.passed && check.notCoveredCount > 0 && !check.confirmation;
}

/** Whether students can be graded with what was checked. */
export function isUsableCheck(check: GraderCheck): boolean {
  return check.passed && !needsConfirmation(check);
}

/** Who chose to run a step's student code in the grader's container, and when. */
export interface SingleContainerChoice {
  userId: number;
  at: string;
}

/**
 * Whether a step's submissions can be graded, each in a container of its own. Without a
 * usable check for the grader and settings as they are now, they wait, unless the teacher
 * chose to run student code in the grader's container.
 */
export async function stepGraderState(
  step: Pick<Step, 'graderCheck' | 'buildCommand' | 'singleContainer'>,
  /** The config the step grades with, before the platform's caps. */
  config: GraderSettings,
  limits: Pick<GraderSettingsLimits, 'maxGraderMemoryMb'>,
  /** The sha256 of the step's grader zip now. */
  graderSha256: () => Promise<string>,
): Promise<StepGraderStateEnum> {
  if (step.singleContainer) return StepGraderStateEnum.SINGLE_CONTAINER;
  const check = step.graderCheck;
  if (!check) return StepGraderStateEnum.NOT_CHECKED;
  const current =
    isUsableCheck(check) &&
    // An admin may have lowered the maximum since
    checkIsolation(config, limits).length === 0 &&
    check.fingerprint ===
      graderFingerprint(await graderSha256(), step.buildCommand, config);
  return current ? StepGraderStateEnum.READY : StepGraderStateEnum.WAITING;
}

/** Whether submissions to a step in this state are graded. In the others, they wait. */
export function canGrade(state: StepGraderStateEnum | undefined): boolean {
  return (
    state === StepGraderStateEnum.READY ||
    state === StepGraderStateEnum.SINGLE_CONTAINER
  );
}
