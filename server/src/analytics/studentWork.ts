import type { Step } from '../steps/entities/step.entity';
import { meetsStepRequirement } from '../steps/step-completion.rule';
import { stepGrade } from '../steps/step-grade.rule';
import { round1 } from './stats';

/** The parts of a step the numbers are worked out from. */
export type AnalyticsStep = Pick<
  Step,
  | 'id'
  | 'order'
  | 'title'
  | 'points'
  | 'max_attempts'
  | 'min_score'
  | 'unlockedAttempts'
  | 'completionCriterion'
  | 'gradePolicy'
> & {
  /** False for steps students only read and mark as done. */
  takesSubmission: boolean;
  isAutograded: boolean;
};

/** Times here and below are milliseconds since 1970. */
export interface AttemptRow {
  id: number;
  userId: number;
  stepId: number;
  grade: number | null;
  isError: boolean;
  isWaiting: boolean;
  at: number;
  gradedAt: number | null;
}

export interface SolutionRow {
  userId: number;
  stepId: number;
  isComplete: boolean;
  gradeOverride: number | null;
  /** Attempts the teacher granted on top of the step's limit. */
  extraAttempts: number;
  /** When a step with nothing to hand in was marked done. */
  completedAt: number | null;
}

export interface ActivityRow {
  userId: number;
  stepId: number;
  activeSeconds: number;
  reviewSeconds: number;
  firstOpenedAt: number;
  lastActiveAt: number;
}

export enum StepStateEnum {
  COMPLETED = 'COMPLETED',
  /** Handed in and waiting to be graded. */
  WAITING = 'WAITING',
  IN_PROGRESS = 'IN_PROGRESS',
  /** Looked at, nothing handed in. */
  OPENED = 'OPENED',
  NOT_STARTED = 'NOT_STARTED',
}

/** Everything known about one student on one step. */
export interface StudentStep {
  userId: number;
  step: AnalyticsStep;
  state: StepStateEnum;
  /** The grade that counts, as a share of the step's points. Null when nothing is graded. */
  percent: number | null;
  points: number | null;
  /** Oldest first. */
  attempts: AttemptRow[];
  /** Attempts it took to finish the step. Null while it isn't finished. */
  attemptsToComplete: number | null;
  firstPercent: number | null;
  openedAt: number | null;
  lastActiveAt: number | null;
  completedAt: number | null;
  minutes: number | null;
  /** Whether the step was tracked from the start, rather than only known from submissions. */
  isMeasured: boolean;
  /** Looked at it again after finishing, for more than a glance. */
  returned: boolean;
}

const MINUTE_MS = 60 * 1000;
/** Longer than this between two things a student did counts as time away. */
export const SESSION_GAP_MS = 60 * MINUTE_MS;
const RETURN_SECONDS = 60;
/** This many attempts without finishing counts as stuck. */
export const STUCK_ATTEMPTS = 3;

export const toPercent = (points: number, total: number): number =>
  round1((points / total) * 100);

/** Which attempt finished the step, counting from 0, or -1. */
function finishingAttempt(
  step: AnalyticsStep,
  attempts: readonly AttemptRow[],
  extraAttempts: number,
): number {
  const grades: number[] = [];
  return attempts.findIndex((attempt, index) => {
    if (attempt.grade !== null) grades.push(attempt.grade);
    return meetsStepRequirement(step, index + 1, grades, extraAttempts);
  });
}

/**
 * Time per step worked out from when a student did things: the gap before each one is time on
 * its step, unless it is so long they must have been away. What comes after the step was
 * finished doesn't count. The first submission of a sitting has nothing before it, so this
 * reads low, and a step with only such submissions has no estimate.
 */
export function estimateSeconds(
  events: readonly { at: number; stepId: number }[],
  completedAt: ReadonlyMap<number, number>,
): Map<number, number> {
  const seconds = new Map<number, number>();
  const sorted = [...events].sort((a, b) => a.at - b.at);
  for (let i = 1; i < sorted.length; i++) {
    const { at, stepId } = sorted[i];
    const gap = at - sorted[i - 1].at;
    if (gap <= 0 || gap > SESSION_GAP_MS) continue;
    if (at > (completedAt.get(stepId) ?? Infinity)) continue;
    seconds.set(stepId, (seconds.get(stepId) ?? 0) + gap / 1000);
  }
  return seconds;
}

function stateOf(
  isComplete: boolean,
  attempts: readonly AttemptRow[],
  wasOpened: boolean,
): StepStateEnum {
  if (isComplete) return StepStateEnum.COMPLETED;
  if (attempts.at(-1)?.isWaiting) return StepStateEnum.WAITING;
  if (attempts.length > 0) return StepStateEnum.IN_PROGRESS;
  return wasOpened ? StepStateEnum.OPENED : StepStateEnum.NOT_STARTED;
}

/** Whether and when a student finished a step. */
function completionOf(
  step: AnalyticsStep,
  attempts: readonly AttemptRow[],
  solution: SolutionRow | undefined,
): { isComplete: boolean; completedAt: number | null; finishedBy: number } {
  // Nothing handed in: whatever marked it done, as in isSolutionComplete
  if (attempts.length === 0) {
    const isComplete = solution?.isComplete ?? false;
    return {
      isComplete,
      completedAt: isComplete ? (solution?.completedAt ?? null) : null,
      finishedBy: -1,
    };
  }
  const extraAttempts = solution?.extraAttempts ?? 0;
  const finishedBy = finishingAttempt(step, attempts, extraAttempts);
  const override = solution?.gradeOverride ?? null;
  const isComplete =
    override === null
      ? finishedBy >= 0
      : meetsStepRequirement(step, attempts.length, [override], extraAttempts);
  const last = attempts.length - 1;
  return {
    isComplete,
    completedAt: isComplete
      ? attempts[finishedBy >= 0 ? finishedBy : last].at
      : null,
    finishedBy,
  };
}

/**
 * Minutes on a step. The browser only sees time on the page, and many students write their
 * code somewhere else, so the time between opening the step and handing in counts when it is
 * the longer of the two.
 */
function timeOn(
  attempts: readonly AttemptRow[],
  tracked: ActivityRow | undefined,
  estimate: number | undefined,
): { minutes: number | null; isMeasured: boolean } {
  const active = tracked?.activeSeconds ?? 0;
  // Work handed in before the step was first tracked means tracking missed some of it
  const isMeasured =
    tracked !== undefined &&
    active > 0 &&
    !(attempts.length > 0 && attempts[0].at < tracked.firstOpenedAt);
  const seconds = Math.max(estimate ?? 0, active);
  return {
    minutes: seconds > 0 ? round1(seconds / 60) : null,
    isMeasured,
  };
}

/** One student's work on every step of an assignment, in step order. */
export function studentSteps(
  userId: number,
  steps: readonly AnalyticsStep[],
  attempts: readonly AttemptRow[],
  solutions: readonly SolutionRow[],
  activity: readonly ActivityRow[],
): StudentStep[] {
  const solutionOf = new Map(solutions.map((s) => [s.stepId, s]));
  const activityOf = new Map(activity.map((a) => [a.stepId, a]));
  const attemptsOf = new Map<number, AttemptRow[]>();
  for (const attempt of [...attempts].sort(
    (a, b) => a.at - b.at || a.id - b.id,
  )) {
    const own = attemptsOf.get(attempt.stepId) ?? [];
    own.push(attempt);
    attemptsOf.set(attempt.stepId, own);
  }

  const work = steps.map((step) => {
    const own = attemptsOf.get(step.id) ?? [];
    const solution = solutionOf.get(step.id);
    return { step, own, solution, ...completionOf(step, own, solution) };
  });
  const estimates = estimateSeconds(
    [
      ...attempts,
      ...activity.map((a) => ({ at: a.firstOpenedAt, stepId: a.stepId })),
      ...work.flatMap(({ step, own, completedAt }) =>
        own.length === 0 && completedAt !== null
          ? [{ at: completedAt, stepId: step.id }]
          : [],
      ),
    ],
    new Map(
      work.flatMap(({ step, completedAt }) =>
        completedAt === null ? [] : [[step.id, completedAt] as const],
      ),
    ),
  );

  return work.map(
    ({ step, own, solution, isComplete, completedAt, finishedBy }) => {
      const tracked = activityOf.get(step.id);
      const { grade } = stepGrade(
        step,
        solution,
        own.map(({ id, grade, at }) => ({
          id,
          grade,
          createdAt: new Date(at),
        })),
        // Attempts that were never graded earn nothing, even once they are all used
        isComplete && own.length === 0,
      );
      const first = own.find((attempt) => attempt.grade !== null);
      const share = (value: number | null | undefined) =>
        value == null || !step.points ? null : toPercent(value, step.points);

      return {
        userId,
        step,
        state: stateOf(isComplete, own, tracked !== undefined),
        percent: share(grade),
        points: grade,
        attempts: own,
        attemptsToComplete:
          isComplete && finishedBy >= 0 && step.takesSubmission
            ? finishedBy + 1
            : null,
        firstPercent: share(first?.grade),
        openedAt: tracked?.firstOpenedAt ?? null,
        lastActiveAt: tracked?.lastActiveAt ?? null,
        completedAt,
        ...timeOn(own, tracked, estimates.get(step.id)),
        returned: (tracked?.reviewSeconds ?? 0) >= RETURN_SECONDS,
      };
    },
  );
}

export const isStuck = (work: StudentStep): boolean =>
  work.state === StepStateEnum.IN_PROGRESS &&
  work.step.takesSubmission &&
  work.attempts.length >= STUCK_ATTEMPTS;
