import {
  activityOf,
  type AssignmentWork,
  stepStats,
  type StudentWork,
  workByStudent,
} from './assignmentAnalytics';
import type {
  AttemptBarDto,
  AttemptProgressDto,
  StepAnalyticsDto,
  StepStudentDto,
} from './dto/analytics.dto';
import type { LocalClock } from './localTime';
import {
  correlate,
  minutesHistogram,
  percentDistribution,
  round1,
  sum,
  summarize,
} from './stats';
import {
  isStuck,
  StepStateEnum,
  type StudentStep,
  toPercent,
} from './studentWork';

const MINUTE_MS = 60 * 1000;
const QUICK_RETRY_MINUTES = 2;
/** Attempts past this share one bar. */
export const MAX_ATTEMPT_BARS = 10;
const TRAIL_LENGTH = 20;

const isPresent = <T>(value: T | null | undefined): value is T => value != null;

/** How many attempts the step took, and how many of those students are still not done. */
export function attemptBars(work: readonly StudentStep[]): AttemptBarDto[] {
  const tried = work.filter((s) => s.attempts.length > 0);
  if (tried.length === 0) return [];
  const spent = (s: StudentStep) =>
    Math.min(MAX_ATTEMPT_BARS, s.attemptsToComplete ?? s.attempts.length);
  const longest = Math.max(...tried.map(spent));
  return Array.from({ length: longest }, (_, i) => {
    const own = tried.filter((s) => spent(s) === i + 1);
    const completed = own.filter(
      (s) => s.state === StepStateEnum.COMPLETED,
    ).length;
    return {
      attempts: i + 1,
      completed,
      notCompleted: own.length - completed,
    };
  });
}

/** Whether trying again helps: the average grade and share finished at each attempt. */
export function attemptProgress(
  work: readonly StudentStep[],
): AttemptProgressDto[] {
  const tried = work.filter((s) => s.attempts.length > 0);
  if (tried.length === 0) return [];
  const longest = Math.min(
    MAX_ATTEMPT_BARS,
    Math.max(...tried.map((s) => s.attempts.length)),
  );
  return Array.from({ length: longest }, (_, i) => {
    const made = tried.filter((s) => s.attempts.length > i);
    const percents = made.flatMap(({ attempts, step }) => {
      const { grade } = attempts[i];
      return grade === null || !step.points
        ? []
        : [toPercent(grade, step.points)];
    });
    return {
      attempt: i + 1,
      students: made.length,
      meanPercent:
        percents.length > 0 ? round1(sum(percents) / percents.length) : null,
      completedPercent: toPercent(
        tried.filter(
          (s) => s.attemptsToComplete !== null && s.attemptsToComplete <= i + 1,
        ).length,
        tried.length,
      ),
    };
  });
}

/** Minutes between getting a grade and handing in the next attempt. */
function retryGaps(work: readonly StudentStep[]): number[] {
  return work.flatMap(({ attempts }) =>
    attempts.slice(1).flatMap((attempt, i) => {
      const previous = attempts[i];
      const gap = attempt.at - (previous.gradedAt ?? previous.at);
      return gap >= 0 ? [gap / MINUTE_MS] : [];
    }),
  );
}

function studentRow(
  { student, steps }: StudentWork,
  index: number,
): StepStudentDto {
  const work = steps[index];
  const last = Math.max(
    work.attempts.at(-1)?.at ?? 0,
    work.completedAt ?? 0,
    work.lastActiveAt ?? 0,
  );
  return {
    ...student,
    state: work.state,
    attempts: work.step.takesSubmission ? work.attempts.length : 0,
    isStuck: isStuck(work),
    firstPercent: work.firstPercent,
    percent: work.percent,
    minutes: work.minutes,
    isMeasured: work.isMeasured,
    trail: work.attempts
      .flatMap(({ grade }) =>
        grade === null || !work.step.points
          ? []
          : [toPercent(grade, work.step.points)],
      )
      .slice(-TRAIL_LENGTH),
    lastActiveAt: last > 0 ? new Date(last) : null,
  };
}

export type StepNumbers = Omit<
  StepAnalyticsDto,
  'assignment' | 'errors' | 'feedback'
>;

/** Null when the step isn't one of the assignment's published steps. */
export function analyzeStep(
  work: AssignmentWork,
  stepId: number,
  clock: LocalClock,
): StepNumbers | null {
  const index = work.steps.findIndex((s) => s.id === stepId);
  if (index < 0) return null;
  const byStudent = workByStudent(work);
  const own = byStudent.map((s) => s.steps[index]);
  const tried = work.steps[index].takesSubmission ? own : [];
  const gaps = retryGaps(tried);
  const attempts = tried.flatMap((s) => s.attempts);
  const timed = own.filter(
    (s) => s.minutes !== null && s.state === StepStateEnum.COMPLETED,
  );
  const step = stepStats(work.steps, byStudent)[index];

  return {
    studentCount: byStudent.length,
    stepCount: work.steps.length,
    previousStepId: work.steps[index - 1]?.id ?? null,
    nextStepId: work.steps[index + 1]?.id ?? null,
    step,
    firstGrades: percentDistribution(
      tried.map((s) => s.firstPercent).filter(isPresent),
    ),
    finalGrades: percentDistribution(
      tried.map((s) => s.percent).filter(isPresent),
    ),
    attemptBars: attemptBars(tried),
    attemptProgress: attemptProgress(tried),
    minutesBins: minutesHistogram(
      timed.map((s) => s.minutes).filter(isPresent),
    ),
    retryGap: summarize(gaps),
    quickRetries: gaps.filter((gap) => gap < QUICK_RETRY_MINUTES).length,
    retries: gaps.length,
    gradingWait: summarize(
      attempts.flatMap((a) =>
        a.gradedAt === null ? [] : [(a.gradedAt - a.at) / MINUTE_MS],
      ),
    ),
    minutesVsGrade: correlate(
      timed.flatMap((s): [number, number][] =>
        s.minutes === null || s.percent === null
          ? []
          : [[s.minutes, s.percent]],
      ),
    ),
    activity: activityOf(
      attempts,
      own.map((s) => s.completedAt).filter(isPresent),
      clock,
    ),
    students: byStudent.map((s) => studentRow(s, index)),
  };
}
