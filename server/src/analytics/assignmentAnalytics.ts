import type {
  ActivityDto,
  AssignmentAnalyticsDto,
  AssignmentStudentDto,
  InsightDto,
  StepStatsDto,
} from './dto/analytics.dto';
import {
  InsightKindEnum,
  StudentFlagEnum,
  StudentProgressEnum,
} from './dto/analytics.dto';
import { datesBetween, type LocalClock, weekHeatmap } from './localTime';
import {
  correlate,
  percentDistribution,
  round1,
  sum,
  summarize,
} from './stats';
import {
  type ActivityRow,
  type AnalyticsStep,
  type AttemptRow,
  isStuck,
  type SolutionRow,
  StepStateEnum,
  type StudentStep,
  studentSteps,
  toPercent,
} from './studentWork';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export interface AnalyticsStudent {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
}

/** One assignment's work by the students enrolled now, as loaded from the database. */
export interface AssignmentWork {
  /** Published steps, in order. */
  steps: AnalyticsStep[];
  students: AnalyticsStudent[];
  attempts: AttemptRow[];
  solutions: SolutionRow[];
  activity: ActivityRow[];
  /** Grades the teacher set for the whole assignment, by student. */
  overrides: Map<number, number>;
  /** Due dates of the students who have their own, by student. */
  ownDueDates: Map<number, number>;
  dueAt: number | null;
}

export interface StudentWork {
  student: AnalyticsStudent;
  steps: StudentStep[];
}

const isPresent = <T>(value: T | null | undefined): value is T => value != null;

function groupByUser<T extends { userId: number }>(
  rows: readonly T[],
): Map<number, T[]> {
  const groups = new Map<number, T[]>();
  for (const row of rows) {
    const own = groups.get(row.userId);
    if (own) own.push(row);
    else groups.set(row.userId, [row]);
  }
  return groups;
}

export function workByStudent(work: AssignmentWork): StudentWork[] {
  const attempts = groupByUser(work.attempts);
  const solutions = groupByUser(work.solutions);
  const activity = groupByUser(work.activity);
  return work.students.map((student) => ({
    student,
    steps: studentSteps(
      student.id,
      work.steps,
      attempts.get(student.id) ?? [],
      solutions.get(student.id) ?? [],
      activity.get(student.id) ?? [],
    ),
  }));
}

// --- Steps ---------------------------------------------------------------------------

/** When the student last did something on a step, or null. */
function lastTouched(step: StudentStep): number | null {
  const times = [
    step.attempts.at(-1)?.at,
    step.completedAt,
    step.lastActiveAt,
  ].filter(isPresent);
  return times.length > 0 ? Math.max(...times) : null;
}

/** The unfinished step a student who hasn't finished the assignment was last working on. */
function stoppedAt(steps: readonly StudentStep[]): number | null {
  const open = steps.filter((s) => s.state !== StepStateEnum.COMPLETED);
  if (open.length === 0 || steps.every((s) => lastTouched(s) === null)) {
    return null;
  }
  const touched = open
    .map((s) => ({ id: s.step.id, at: lastTouched(s) }))
    .filter((s): s is { id: number; at: number } => s.at !== null)
    .sort((a, b) => b.at - a.at);
  // Finished one and never opened the next: that next one is where they are
  return touched[0]?.id ?? open[0].step.id;
}

/** How well each step's grade agrees with the student's grade on all the other steps. */
function discriminationOf(
  stepIndex: number,
  students: readonly StudentWork[],
): number | null {
  const pairs = students.flatMap(({ steps }): [number, number][] => {
    const own = steps[stepIndex].percent;
    const others = steps.filter(
      (s, i) => i !== stepIndex && s.points !== null && s.step.takesSubmission,
    );
    const possible = sum(others.map((s) => s.step.points));
    if (own === null || possible === 0) return [];
    return [[own, toPercent(sum(others.map((s) => s.points ?? 0)), possible)]];
  });
  return correlate(pairs).r;
}

export function stepStats(
  steps: readonly AnalyticsStep[],
  students: readonly StudentWork[],
): StepStatsDto[] {
  const stops = students.map((s) => stoppedAt(s.steps));
  return steps.map((step, index) => {
    const own = students.map((s) => s.steps[index]);
    const count = (test: (s: StudentStep) => boolean) =>
      own.filter(test).length;
    const tried = own.filter((s) => s.attempts.length > 0);
    const timed = own.filter(
      (s) => s.minutes !== null && s.state === StepStateEnum.COMPLETED,
    );
    const isGraded = step.takesSubmission;
    return {
      stepId: step.id,
      number: index + 1,
      title: step.title ?? null,
      points: step.points,
      takesSubmission: step.takesSubmission,
      isAutograded: step.isAutograded,
      opened: count((s) => s.state !== StepStateEnum.NOT_STARTED),
      attempted: tried.length,
      waiting: count((s) => s.state === StepStateEnum.WAITING),
      completed: count((s) => s.state === StepStateEnum.COMPLETED),
      stuck: count(isStuck),
      stoppedHere: stops.filter((id) => id === step.id).length,
      returned: count((s) => s.returned),
      score: isGraded
        ? summarize(own.map((s) => s.percent).filter(isPresent))
        : null,
      attempts: isGraded
        ? summarize(tried.map((s) => s.attempts.length))
        : null,
      totalAttempts: isGraded ? sum(tried.map((s) => s.attempts.length)) : 0,
      firstTryPercent:
        isGraded && tried.length > 0
          ? toPercent(
              count((s) => s.attemptsToComplete === 1),
              tried.length,
            )
          : null,
      minutes: summarize(timed.map((s) => s.minutes).filter(isPresent)),
      measuredTimes: timed.filter((s) => s.isMeasured).length,
      gradingErrors: sum(
        own.map((s) => s.attempts.filter((a) => a.isError).length),
      ),
      discrimination: isGraded ? discriminationOf(index, students) : null,
    };
  });
}

// --- Students ------------------------------------------------------------------------

const INACTIVE_MS = 7 * DAY_MS;
const DUE_SOON_MS = 3 * DAY_MS;
const LOW_Z_SCORE = -1.5;
/** Below this many grades, "well below the class" means nothing. */
const MIN_FOR_CLASS = 8;
const LOW_PERCENT = 60;

const toDate = (at: number | null): Date | null =>
  at === null ? null : new Date(at);

function studentRow(
  { student, steps }: StudentWork,
  work: AssignmentWork,
  totalPoints: number,
  now: number,
): AssignmentStudentDto {
  const attempts = steps
    .filter((s) => s.step.takesSubmission)
    .flatMap((s) => s.attempts);
  const starts = steps
    .flatMap((s) => [s.openedAt, s.attempts[0]?.at, s.completedAt])
    .filter(isPresent);
  const touches = steps.map(lastTouched).filter(isPresent);
  const startedAt = starts.length > 0 ? Math.min(...starts) : null;
  const lastActiveAt = touches.length > 0 ? Math.max(...touches) : null;
  const completed = steps.filter((s) => s.state === StepStateEnum.COMPLETED);
  const hasStarted = steps.some((s) => s.state !== StepStateEnum.NOT_STARTED);
  const isFinished = steps.length > 0 && completed.length === steps.length;
  const progress = isFinished
    ? StudentProgressEnum.FINISHED
    : hasStarted
      ? StudentProgressEnum.IN_PROGRESS
      : StudentProgressEnum.NOT_STARTED;

  const graded = steps.map((s) => s.points).filter(isPresent);
  const points =
    work.overrides.get(student.id) ?? (graded.length > 0 ? sum(graded) : null);
  const minutes = steps.map((s) => s.minutes).filter(isPresent);
  const doneTimes = completed.map((s) => s.completedAt).filter(isPresent);
  const finishedAt =
    isFinished && doneTimes.length > 0 ? Math.max(...doneTimes) : null;

  const dueAt = work.ownDueDates.get(student.id) ?? work.dueAt;
  const isLate =
    dueAt !== null &&
    hasStarted &&
    (isFinished ? finishedAt !== null && finishedAt > dueAt : now > dueAt);
  const flags: StudentFlagEnum[] = [];
  if (steps.some(isStuck)) flags.push(StudentFlagEnum.STUCK);
  if (
    progress === StudentProgressEnum.IN_PROGRESS &&
    // Waiting on a grade is not going quiet
    !steps.some((s) => s.state === StepStateEnum.WAITING) &&
    lastActiveAt !== null &&
    now - lastActiveAt > INACTIVE_MS
  ) {
    flags.push(StudentFlagEnum.INACTIVE);
  }
  if (!hasStarted && dueAt !== null && dueAt - now < DUE_SOON_MS) {
    flags.push(StudentFlagEnum.NOT_STARTED);
  }
  if (isLate) flags.push(StudentFlagEnum.LATE);

  return {
    ...student,
    progress,
    percent:
      points === null || totalPoints === 0
        ? null
        : toPercent(points, totalPoints),
    points,
    completedSteps: completed.length,
    attempts: attempts.length,
    minutes: minutes.length > 0 ? round1(sum(minutes)) : null,
    startedAt: toDate(startedAt),
    lastActiveAt: toDate(lastActiveAt),
    finishedAt: toDate(finishedAt),
    leadHours:
      dueAt === null || startedAt === null
        ? null
        : round1((dueAt - startedAt) / HOUR_MS),
    flags,
    cells: steps.map((s) => ({
      state: s.state,
      percent: s.percent,
      attempts: s.attempts.length,
      minutes: s.minutes,
    })),
  };
}

/** Marks finished students whose grade is low, on its own or next to the rest of the class. */
function flagLowGrades(students: readonly AssignmentStudentDto[]) {
  const finished = students.filter(
    (s) => s.progress === StudentProgressEnum.FINISHED && s.percent !== null,
  );
  const summary = summarize(finished.map((s) => s.percent).filter(isPresent));
  if (!summary) return;
  for (const student of finished) {
    const percent = student.percent ?? 0;
    const isOutlier =
      summary.count >= MIN_FOR_CLASS &&
      summary.stdDev > 0 &&
      (percent - summary.mean) / summary.stdDev <= LOW_Z_SCORE;
    if (percent < LOW_PERCENT || isOutlier) {
      student.flags.push(StudentFlagEnum.LOW_GRADE);
    }
  }
}

// --- Activity over time --------------------------------------------------------------

const MAX_DAILY_ENTRIES = 60;

/** Submissions per day, or per week when there are many days, with the quiet ones included. */
export function activityOf(
  attempts: readonly Pick<AttemptRow, 'at' | 'userId'>[],
  completions: readonly number[],
  clock: LocalClock,
): ActivityDto {
  const weekHours = weekHeatmap(
    attempts.map((a) => a.at),
    clock,
  );
  const moments = [...attempts.map((a) => a.at), ...completions].sort(
    (a, b) => a - b,
  );
  if (moments.length === 0) return { bucketDays: 1, days: [], weekHours };

  const first = clock(moments[0]).date;
  const last = clock(moments[moments.length - 1]).date;
  const daily = datesBetween(first, last);
  const bucketDays = daily.length > MAX_DAILY_ENTRIES ? 7 : 1;
  const dates =
    bucketDays === 1 ? daily : datesBetween(first, last, bucketDays);
  const start = Date.parse(first);
  const days = dates.map((date) => ({
    date,
    submissions: 0,
    students: new Set<number>(),
    stepsCompleted: 0,
  }));
  const dayOf = (at: number) =>
    days[
      Math.floor((Date.parse(clock(at).date) - start) / (bucketDays * DAY_MS))
    ];
  for (const { at, userId } of attempts) {
    const day = dayOf(at);
    day.submissions += 1;
    day.students.add(userId);
  }
  for (const at of completions) dayOf(at).stepsCompleted += 1;
  return {
    bucketDays,
    days: days.map((day) => ({ ...day, students: day.students.size })),
    weekHours,
  };
}

// --- Findings ------------------------------------------------------------------------

const MIN_STUDENTS_FOR_INSIGHT = 5;

interface InsightInput {
  steps: StepStatsDto[];
  startedCount: number;
  attempts: readonly AttemptRow[];
  dueAt: number | null;
  now: number;
  leadR: number | null;
}

const highest = (
  steps: readonly StepStatsDto[],
  value: (step: StepStatsDto) => number | null,
): { step: StepStatsDto; value: number } | null =>
  steps
    .map((step) => ({ step, value: value(step) }))
    .filter((s): s is { step: StepStatsDto; value: number } => s.value !== null)
    .reduce<{ step: StepStatsDto; value: number } | null>(
      (best, s) => (best === null || s.value > best.value ? s : best),
      null,
    );

/**
 * What a teacher would want pointed out, most pressing first. Each needs enough students
 * behind it, and at most one step per kind so the list stays readable.
 */
export function findInsights({
  steps,
  startedCount,
  attempts,
  dueAt,
  now,
  leadR,
}: InsightInput): InsightDto[] {
  const insights: InsightDto[] = [];
  const add = (
    kind: InsightKindEnum,
    stepId: number | null,
    value: number,
    compare: number | null = null,
  ) => insights.push({ kind, stepId, value, compare });

  const graded = steps.filter(
    (s) => s.takesSubmission && s.attempted >= MIN_STUDENTS_FOR_INSIGHT,
  );

  const stop = highest(steps, (s) => s.stoppedHere);
  if (stop && stop.value >= 3 && stop.value >= startedCount * 0.15) {
    add(
      InsightKindEnum.BOTTLENECK,
      stop.step.stepId,
      stop.value,
      sum(steps.map((s) => s.stoppedHere)),
    );
  }

  const stuck = highest(steps, (s) => s.stuck);
  if (stuck && stuck.value > 0) {
    add(InsightKindEnum.STUCK, stuck.step.stepId, stuck.value);
  }

  const errors = highest(graded, (s) =>
    toPercent(s.gradingErrors, s.totalAttempts),
  );
  if (errors && errors.value >= 5) {
    add(InsightKindEnum.GRADING_ERRORS, errors.step.stepId, errors.value);
  }

  const hardest = highest(graded, (s) => (s.score ? 100 - s.score.mean : null));
  if (hardest && graded.length > 1 && hardest.value >= 25) {
    const others = graded.filter((s) => s !== hardest.step);
    add(
      InsightKindEnum.HARDEST,
      hardest.step.stepId,
      round1(100 - hardest.value),
      round1(
        sum(others.map((s) => s.score?.mean ?? 0)) /
          Math.max(1, others.filter((s) => s.score).length),
      ),
    );
  }

  // A step that takes a much bigger share of the time than of the points
  const totalMinutes = sum(steps.map((s) => s.minutes?.median ?? 0));
  const totalPoints = sum(steps.map((s) => s.points));
  const sink = highest(steps, (s) =>
    s.minutes && s.minutes.count >= MIN_STUDENTS_FOR_INSIGHT && totalMinutes > 0
      ? toPercent(s.minutes.median, totalMinutes)
      : null,
  );
  if (sink && steps.length > 1 && totalPoints > 0) {
    const pointShare = toPercent(sink.step.points, totalPoints);
    if (sink.value >= 25 && sink.value >= pointShare * 1.5) {
      add(InsightKindEnum.TIME_SINK, sink.step.stepId, sink.value, pointShare);
    }
  }

  const retried = highest(graded, (s) => s.attempts?.mean ?? null);
  if (retried && retried.value >= 2.5) {
    add(InsightKindEnum.MANY_ATTEMPTS, retried.step.stepId, retried.value);
  }

  if (dueAt !== null && now >= dueAt - DAY_MS) {
    const rushed = attempts.filter(
      (a) => a.at <= dueAt && a.at > dueAt - DAY_MS,
    ).length;
    const share = attempts.length > 0 ? toPercent(rushed, attempts.length) : 0;
    if (attempts.length >= 20 && share >= 35) {
      add(InsightKindEnum.LAST_DAY_RUSH, null, share);
    }
  }

  if (leadR !== null && leadR >= 0.3) {
    add(InsightKindEnum.EARLY_START, null, leadR);
  }

  const weak = highest(graded, (s) =>
    s.discrimination === null || s.attempted < 10 ? null : -s.discrimination,
  );
  if (weak && weak.value > -0.1) {
    add(InsightKindEnum.WEAK_SIGNAL, weak.step.stepId, -weak.value || 0);
  }

  const revisited = highest(steps, (s) => s.returned);
  if (
    revisited &&
    revisited.value >= MIN_STUDENTS_FOR_INSIGHT &&
    revisited.value >= revisited.step.completed * 0.3
  ) {
    add(InsightKindEnum.REVISITED, revisited.step.stepId, revisited.value);
  }

  const easy = highest(graded, (s) => s.firstTryPercent);
  if (easy && easy.value >= 90 && easy.step.attempted >= 10) {
    add(InsightKindEnum.EASY, easy.step.stepId, easy.value);
  }
  return insights;
}

// --- All together --------------------------------------------------------------------

export type AssignmentNumbers = Omit<AssignmentAnalyticsDto, 'assignment'>;

/** Attempts on steps that take one; older versions stored "mark as done" as an attempt too. */
export function handedInOf(work: AssignmentWork): AttemptRow[] {
  const taking = new Set(
    work.steps.filter((s) => s.takesSubmission).map((s) => s.id),
  );
  return work.attempts.filter((a) => taking.has(a.stepId));
}

/** Every step finished, as moments. */
export const completionsOf = (students: readonly StudentWork[]): number[] =>
  students.flatMap((s) => s.steps.map((w) => w.completedAt)).filter(isPresent);

export function analyzeAssignment(
  work: AssignmentWork,
  clock: LocalClock,
  now: number,
  byStudent: readonly StudentWork[] = workByStudent(work),
): AssignmentNumbers {
  const steps = stepStats(work.steps, byStudent);
  const handedIn = handedInOf(work);
  const totalPoints = sum(work.steps.map((s) => s.points));
  const students = byStudent.map((s) => studentRow(s, work, totalPoints, now));
  flagLowGrades(students);

  const finished = students.filter(
    (s) => s.progress === StudentProgressEnum.FINISHED,
  );
  const startedCount = students.filter(
    (s) => s.progress !== StudentProgressEnum.NOT_STARTED,
  ).length;
  // An unfinished assignment scores low for being unfinished, so these compare finished ones
  const gradeAgainst = (value: (s: AssignmentStudentDto) => number | null) =>
    correlate(
      finished.flatMap((s): [number, number][] => {
        const x = value(s);
        return x === null || s.percent === null ? [] : [[x, s.percent]];
      }),
    );
  const leadVsGrade = gradeAgainst((s) => s.leadHours);
  const { dueAt } = work;

  return {
    totalPoints,
    studentCount: students.length,
    startedCount,
    finishedCount: finished.length,
    onTimeCount: finished.filter((s) => !s.flags.includes(StudentFlagEnum.LATE))
      .length,
    totalAttempts: handedIn.length,
    grades: percentDistribution(
      students.map((s) => s.percent).filter(isPresent),
    ),
    finishedGrades: percentDistribution(
      finished.map((s) => s.percent).filter(isPresent),
    ),
    minutes: summarize(finished.map((s) => s.minutes).filter(isPresent)),
    steps,
    students,
    activity: activityOf(handedIn, completionsOf(byStudent), clock),
    leadVsGrade,
    minutesVsGrade: gradeAgainst((s) => s.minutes),
    attemptsVsGrade: gradeAgainst((s) => s.attempts),
    insights: findInsights({
      steps,
      startedCount,
      attempts: handedIn,
      dueAt,
      now,
      leadR: leadVsGrade.r,
    }),
  };
}
