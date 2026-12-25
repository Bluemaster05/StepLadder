import { StepCompletionCriterionEnum } from '../steps/enums/stepCompletionCriterion.enum';
import { StepGradePolicyEnum } from '../steps/enums/stepGradePolicy.enum';
import {
  activityOf,
  analyzeAssignment,
  type AssignmentWork,
} from './assignmentAnalytics';
import { analyzeCourse } from './courseAnalytics';
import {
  InsightKindEnum,
  StudentFlagEnum,
  StudentProgressEnum,
} from './dto/analytics.dto';
import { feedbackLines, feedbackThemes } from './feedbackThemes';
import { localClock } from './localTime';
import { analyzeStep } from './stepAnalytics';
import {
  correlate,
  minutesHistogram,
  percentDistribution,
  summarize,
} from './stats';
import {
  type ActivityRow,
  type AnalyticsStep,
  type AttemptRow,
  estimateSeconds,
  StepStateEnum,
  studentSteps,
} from './studentWork';

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const START = Date.parse('2026-10-05T14:00:00Z');
const utc = localClock('UTC');

const step = (
  id: number,
  overrides: Partial<AnalyticsStep> = {},
): AnalyticsStep => ({
  id,
  order: id,
  title: `Step ${id}`,
  points: 10,
  max_attempts: null,
  min_score: null,
  unlockedAttempts: undefined,
  completionCriterion: StepCompletionCriterionEnum.FULL_POINTS,
  gradePolicy: StepGradePolicyEnum.HIGHEST,
  takesSubmission: true,
  isAutograded: true,
  ...overrides,
});

let nextId = 1;
const attempt = (
  userId: number,
  stepId: number,
  grade: number | null,
  at: number,
  overrides: Partial<AttemptRow> = {},
): AttemptRow => ({
  id: nextId++,
  userId,
  stepId,
  grade,
  at,
  gradedAt: grade === null ? null : at,
  isError: false,
  isWaiting: false,
  ...overrides,
});

const tracked = (
  userId: number,
  stepId: number,
  minutes: number,
  firstOpenedAt: number,
  overrides: Partial<ActivityRow> = {},
): ActivityRow => ({
  userId,
  stepId,
  activeSeconds: minutes * 60,
  reviewSeconds: 0,
  firstOpenedAt,
  lastActiveAt: firstOpenedAt + minutes * MINUTE,
  ...overrides,
});

const people = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    firstName: `First${i + 1}`,
    lastName: `Last${i + 1}`,
    email: `s${i + 1}@example.com`,
  }));

const work = (overrides: Partial<AssignmentWork>): AssignmentWork => ({
  steps: [step(1)],
  students: people(1),
  attempts: [],
  solutions: [],
  activity: [],
  overrides: new Map(),
  ownDueDates: new Map(),
  dueAt: null,
  ...overrides,
});

describe('stats', () => {
  it('summarizes numbers', () => {
    expect(summarize([])).toBeNull();
    expect(summarize([10, 20, 30, 40])).toEqual({
      count: 4,
      mean: 25,
      median: 25,
      stdDev: 11.2,
      min: 10,
      q1: 17.5,
      q3: 32.5,
      max: 40,
      skew: 0,
    });
    // Nothing to be lopsided about
    expect(summarize([5, 5, 5])?.skew).toBeNull();
    expect(summarize([90, 92, 95, 20])?.skew).toBeLessThan(0);
  });

  it('puts percentages in tens, with extra credit in the last one', () => {
    expect(percentDistribution([0, 9.9, 10, 89.9, 90, 100, 110]).bins).toEqual([
      2, 1, 0, 0, 0, 0, 0, 0, 1, 3,
    ]);
  });

  it('keeps one long time from stretching the histogram', () => {
    expect(minutesHistogram([])).toEqual([]);
    const bins = minutesHistogram([
      ...Array.from({ length: 40 }, (_, i) => i % 10),
      900,
    ]);
    expect(bins.length).toBeLessThanOrEqual(13);
    expect(bins.at(-1)).toMatchObject({ to: null, count: 1 });
    expect(bins.reduce((sum, b) => sum + b.count, 0)).toBe(41);
  });

  it('correlates only with enough pairs that vary', () => {
    const pairs = (n: number, y: (x: number) => number) =>
      Array.from({ length: n }, (_, x): [number, number] => [x, y(x)]);
    expect(correlate(pairs(7, (x) => x))).toEqual({ r: null, count: 7 });
    expect(correlate(pairs(8, (x) => 2 * x + 1)).r).toBe(1);
    expect(correlate(pairs(8, (x) => -x)).r).toBe(-1);
    expect(correlate(pairs(8, () => 3)).r).toBeNull();
  });
});

describe('localClock', () => {
  it("uses the reader's day and hour", () => {
    const at = Date.parse('2026-10-05T02:30:00Z');
    expect(utc(at)).toEqual({ date: '2026-10-05', weekday: 1, hour: 2 });
    expect(localClock('America/New_York')(at)).toEqual({
      date: '2026-10-04',
      weekday: 0,
      hour: 22,
    });
  });

  it('refuses a zone that does not exist', () => {
    expect(() => localClock('Mars/Olympus')).toThrow('time zone');
  });
});

describe('time on a step', () => {
  it('counts gaps between things a student did, but not time away or after finishing', () => {
    const seconds = estimateSeconds(
      [
        { at: START, stepId: 1 },
        { at: START + 20 * MINUTE, stepId: 1 },
        { at: START + 50 * MINUTE, stepId: 2 },
        // The next day
        { at: START + DAY, stepId: 2 },
        { at: START + DAY + 5 * MINUTE, stepId: 2 },
      ],
      new Map([[2, START + 50 * MINUTE]]),
    );
    expect(seconds).toEqual(
      new Map([
        [1, 20 * 60],
        [2, 30 * 60],
      ]),
    );
  });

  const timeOf = (activity: ActivityRow[], attempts: AttemptRow[]) => {
    const [{ minutes, isMeasured }] = studentSteps(
      1,
      [step(1)],
      attempts,
      [],
      activity,
    );
    return { minutes, isMeasured };
  };

  it('takes the longer of the browser time and the time from opening to handing in', () => {
    const handedIn = [attempt(1, 1, 10, START + 40 * MINUTE)];
    // Wrote the code in another program
    expect(timeOf([tracked(1, 1, 5, START)], handedIn)).toEqual({
      minutes: 40,
      isMeasured: true,
    });
    expect(timeOf([tracked(1, 1, 55, START)], handedIn).minutes).toBe(55);
  });

  it('is an estimate when tracking began after the first attempt', () => {
    expect(
      timeOf(
        [tracked(1, 1, 3, START + 30 * MINUTE)],
        [
          attempt(1, 1, 4, START),
          attempt(1, 1, 10, START + 25 * MINUTE),
          attempt(1, 1, 10, START + 35 * MINUTE),
        ],
      ),
    ).toEqual({ minutes: 25, isMeasured: false });
  });

  it('is unknown when there is one submission and nothing before it', () => {
    expect(timeOf([], [attempt(1, 1, 10, START)]).minutes).toBeNull();
  });
});

describe('studentSteps', () => {
  const only = (
    s: AnalyticsStep,
    attempts: AttemptRow[],
    solution: {
      isComplete?: boolean;
      gradeOverride?: number;
      extraAttempts?: number;
    } | null = null,
  ) =>
    studentSteps(
      1,
      [s],
      attempts,
      solution
        ? [
            {
              userId: 1,
              stepId: s.id,
              isComplete: solution.isComplete ?? false,
              gradeOverride: solution.gradeOverride ?? null,
              extraAttempts: solution.extraAttempts ?? 0,
              completedAt: START,
            },
          ]
        : [],
      [],
    )[0];

  it('finds the attempt that finished the step, whatever order the rows come in', () => {
    const later = attempt(1, 1, 10, START + 2 * MINUTE);
    const result = only(step(1), [
      attempt(1, 1, 8, START + 3 * MINUTE),
      later,
      attempt(1, 1, 5, START),
    ]);
    expect(result).toMatchObject({
      state: StepStateEnum.COMPLETED,
      attemptsToComplete: 2,
      completedAt: later.at,
      firstPercent: 50,
      percent: 100,
    });
  });

  it('follows the grade policy and a teacher override', () => {
    const attempts = [
      attempt(1, 1, 8, START),
      attempt(1, 1, 6, START + MINUTE),
    ];
    const latest = step(1, { gradePolicy: StepGradePolicyEnum.LATEST });
    expect(only(latest, attempts).percent).toBe(60);
    expect(only(step(1), attempts, { gradeOverride: 10 })).toMatchObject({
      percent: 100,
      state: StepStateEnum.COMPLETED,
      attemptsToComplete: null,
    });
  });

  it('is not out of attempts while the student has extra ones', () => {
    const limited = step(1, { max_attempts: 2 });
    const attempts = [
      attempt(1, 1, 3, START),
      attempt(1, 1, 4, START + MINUTE),
    ];
    expect(only(limited, attempts).state).toBe(StepStateEnum.COMPLETED);
    expect(only(limited, attempts, { extraAttempts: 1 }).state).toBe(
      StepStateEnum.IN_PROGRESS,
    );
  });

  it('knows a step that is marked done, waiting, or untouched', () => {
    const read = step(1, { takesSubmission: false, isAutograded: false });
    expect(only(read, [], { isComplete: true })).toMatchObject({
      state: StepStateEnum.COMPLETED,
      completedAt: START,
      percent: 100,
      attemptsToComplete: null,
    });
    expect(
      only(step(1), [attempt(1, 1, null, START, { isWaiting: true })]).state,
    ).toBe(StepStateEnum.WAITING);
    expect(only(step(1), []).state).toBe(StepStateEnum.NOT_STARTED);
  });
});

describe('analyzeAssignment', () => {
  it('counts where students are and flags the ones who need help', () => {
    const dueAt = START + 2 * DAY;
    const result = analyzeAssignment(
      work({
        steps: [step(1), step(2)],
        students: people(5),
        dueAt,
        attempts: [
          // 1: finished on time
          attempt(1, 1, 10, START),
          attempt(1, 2, 10, START + 10 * MINUTE),
          // 2: finished late
          attempt(2, 1, 10, START),
          attempt(2, 2, 10, dueAt + DAY),
          // 3: stuck on step 2 and gone quiet
          attempt(3, 1, 10, START),
          ...[1, 2, 3].map((n) => attempt(3, 2, 4, START + n * MINUTE)),
          // 4: waiting for a grade
          attempt(4, 1, null, START, { isWaiting: true }),
        ],
      }),
      utc,
      START + 20 * DAY,
    );

    expect(result).toMatchObject({
      totalPoints: 20,
      studentCount: 5,
      startedCount: 4,
      finishedCount: 2,
      onTimeCount: 1,
      totalAttempts: 9,
    });
    expect(result.students.map((s) => [s.progress, s.flags])).toEqual([
      [StudentProgressEnum.FINISHED, []],
      [StudentProgressEnum.FINISHED, [StudentFlagEnum.LATE]],
      [
        StudentProgressEnum.IN_PROGRESS,
        [StudentFlagEnum.STUCK, StudentFlagEnum.INACTIVE, StudentFlagEnum.LATE],
      ],
      [StudentProgressEnum.IN_PROGRESS, [StudentFlagEnum.LATE]],
      [StudentProgressEnum.NOT_STARTED, [StudentFlagEnum.NOT_STARTED]],
    ]);
    expect(result.students.map((s) => s.percent)).toEqual([
      100,
      100,
      70,
      null,
      null,
    ]);
    expect(result.students[0].leadHours).toBe(48);
    expect(result.steps[1]).toMatchObject({
      attempted: 3,
      completed: 2,
      stuck: 1,
      stoppedHere: 1,
      firstTryPercent: 66.7,
      totalAttempts: 5,
    });
    expect(result.steps[0]).toMatchObject({ waiting: 1, stoppedHere: 1 });
  });

  it('uses the grade set for the whole assignment, and flags low ones', () => {
    const { students } = analyzeAssignment(
      work({
        attempts: [attempt(1, 1, 10, START)],
        overrides: new Map([[1, 4]]),
      }),
      utc,
      START,
    );
    expect(students[0]).toMatchObject({
      percent: 40,
      flags: [StudentFlagEnum.LOW_GRADE],
    });
  });

  it("goes by a student's own due date", () => {
    const result = analyzeAssignment(
      work({
        students: people(2),
        dueAt: START,
        ownDueDates: new Map([[2, START + 3 * DAY]]),
        attempts: [
          attempt(1, 1, 10, START + DAY),
          attempt(2, 1, 10, START + DAY),
        ],
      }),
      utc,
      START + 5 * DAY,
    );
    expect(result.onTimeCount).toBe(1);
    expect(result.students.map((s) => s.flags)).toEqual([
      [StudentFlagEnum.LATE],
      [],
    ]);
    expect(result.students[1].leadHours).toBe(48);
  });

  it('has nothing to say about an empty class', () => {
    expect(analyzeAssignment(work({ students: [] }), utc, START)).toMatchObject(
      {
        studentCount: 0,
        grades: { summary: null },
        steps: [{ completed: 0, score: null }],
        insights: [],
        activity: { days: [] },
      },
    );
  });

  it('points out what stands out', () => {
    const students = people(12);
    const dueAt = START + DAY;
    const attempts = students.flatMap(({ id }) => {
      const at = START + id * MINUTE;
      return [
        // Easy: everyone passes at once
        attempt(id, 1, 10, at),
        // Hard: three tries, some of them failing to grade, and a third never pass
        attempt(id, 2, 2, at + 10 * MINUTE),
        attempt(id, 2, null, at + 30 * MINUTE, { isError: true }),
        attempt(id, 2, id <= 4 ? 3 : 10, at + 60 * MINUTE),
      ];
    });
    const { insights } = analyzeAssignment(
      work({
        steps: [step(1), step(2)],
        students,
        attempts,
        activity: students.map(({ id }) =>
          tracked(id, 1, 5, START + id * MINUTE - 5 * MINUTE, {
            reviewSeconds: 120,
          }),
        ),
        dueAt,
      }),
      utc,
      dueAt,
    );
    const found = new Map(insights.map((i) => [i.kind, i]));
    expect(found.get(InsightKindEnum.BOTTLENECK)).toMatchObject({
      stepId: 2,
      value: 4,
      compare: 4,
    });
    expect(found.get(InsightKindEnum.STUCK)).toMatchObject({
      stepId: 2,
      value: 4,
    });
    expect(found.get(InsightKindEnum.GRADING_ERRORS)?.value).toBeCloseTo(33.3);
    expect(found.get(InsightKindEnum.HARDEST)).toBeUndefined();
    expect(found.get(InsightKindEnum.TIME_SINK)?.stepId).toBe(2);
    expect(found.get(InsightKindEnum.MANY_ATTEMPTS)?.value).toBe(3);
    expect(found.get(InsightKindEnum.LAST_DAY_RUSH)?.value).toBe(100);
    expect(found.get(InsightKindEnum.REVISITED)?.stepId).toBe(1);
    expect(found.get(InsightKindEnum.EASY)?.stepId).toBe(1);
    // Most pressing first
    expect(insights[0].kind).toBe(InsightKindEnum.BOTTLENECK);
  });
});

describe('activityOf', () => {
  it('fills in quiet days', () => {
    const { bucketDays, days, weekHours } = activityOf(
      [
        { userId: 1, at: START },
        { userId: 1, at: START + MINUTE },
        { userId: 2, at: START + 2 * DAY },
      ],
      [START + 2 * DAY],
      utc,
    );
    expect(bucketDays).toBe(1);
    expect(days).toEqual([
      { date: '2026-10-05', submissions: 2, students: 1, stepsCompleted: 0 },
      { date: '2026-10-06', submissions: 0, students: 0, stepsCompleted: 0 },
      { date: '2026-10-07', submissions: 1, students: 1, stepsCompleted: 1 },
    ]);
    // Monday, 2 PM
    expect(weekHours[1][14]).toBe(2);
  });

  it('switches to weeks over a long time, and keeps every submission', () => {
    const { bucketDays, days } = activityOf(
      [0, 45, 100].map((d) => ({ userId: 1, at: START + d * DAY })),
      [],
      utc,
    );
    expect(bucketDays).toBe(7);
    expect(days.reduce((sum, d) => sum + d.submissions, 0)).toBe(3);
  });
});

describe('analyzeStep', () => {
  it('shows how attempts, retries and waits went', () => {
    const result = analyzeStep(
      work({
        steps: [step(1), step(2)],
        students: people(3),
        attempts: [
          attempt(1, 2, 10, START, { gradedAt: START + 10 * MINUTE }),
          attempt(2, 2, 5, START),
          attempt(2, 2, 10, START + MINUTE),
          attempt(3, 2, 0, START),
          attempt(3, 2, 2, START + 30 * MINUTE),
        ],
      }),
      2,
      utc,
    );
    expect(result).toMatchObject({
      previousStepId: 1,
      nextStepId: null,
      stepCount: 2,
      attemptBars: [
        { attempts: 1, completed: 1, notCompleted: 0 },
        { attempts: 2, completed: 1, notCompleted: 1 },
      ],
      attemptProgress: [
        { attempt: 1, students: 3, meanPercent: 50, completedPercent: 33.3 },
        { attempt: 2, students: 2, meanPercent: 60, completedPercent: 66.7 },
      ],
      retries: 2,
      quickRetries: 1,
      gradingWait: { max: 10 },
    });
    expect(result?.students[2].trail).toEqual([0, 20]);
  });

  it('is null for a step that is not published', () => {
    expect(analyzeStep(work({}), 99, utc)).toBeNull();
  });
});

describe('analyzeCourse', () => {
  it('adds assignments up per student, and forgets old troubles', () => {
    const now = START + 60 * DAY;
    const students = people(1);
    const result = (id: number, dueAt: number, grades: number[]) => {
      const loaded = work({
        students,
        dueAt,
        attempts: grades.map((g, i) => attempt(1, 1, g, START + i * MINUTE)),
      });
      return {
        assignment: {
          id,
          title: `Lab ${id}`,
          courseId: 1,
          courseTitle: 'Course',
          dueDate: new Date(dueAt),
          isPublished: true,
        },
        numbers: analyzeAssignment(loaded, utc, now),
        attempts: loaded.attempts,
        completions: [],
      };
    };
    const old = result(1, START + DAY, [1, 1, 8]);
    const recent = result(2, now - DAY, [10]);
    const course = analyzeCourse(students, [old, recent], utc, now);
    expect(course.students[0]).toMatchObject({
      percent: 90,
      trend: 20,
      finishedCount: 1,
      flags: [],
    });
    expect(course.assignments.map((a) => a.flaggedCount)).toEqual([1, 0]);
    expect(course.totalAttempts).toBe(4);
  });
});

describe('course grades', () => {
  it('leaves out unfinished work until it is due', () => {
    const students = people(1);
    const loaded = work({
      students,
      steps: [step(1), step(2)],
      attempts: [attempt(1, 1, 10, START)],
      dueAt: START + DAY,
    });
    const percentAt = (now: number) =>
      analyzeCourse(
        students,
        [
          {
            assignment: {
              id: 1,
              title: 'Lab',
              courseId: 1,
              courseTitle: 'Course',
              dueDate: new Date(START + DAY),
              isPublished: true,
            },
            numbers: analyzeAssignment(loaded, utc, now),
            attempts: loaded.attempts,
            completions: [],
          },
        ],
        utc,
        now,
      ).students[0].percent;
    expect(percentAt(START)).toBeNull();
    expect(percentAt(START + 2 * DAY)).toBe(50);
  });
});

describe('feedback themes', () => {
  it('keeps the lines that say what went wrong', () => {
    expect(
      feedbackLines(
        '<p>Passed 1 of 3 tests.</p><ul><li>✅ adds</li><li>❌ sorts &lt;b&gt; <em>got 12</em></li><li>❌ sorts &lt;b&gt; <em>got 9</em></li></ul>',
      ),
    ).toEqual(['sorts <b>']);
  });

  it('counts students, and who never fixed it', () => {
    const miss = '<li>❌ sorts</li><li>❌ only here</li>';
    const themes = feedbackThemes([
      { userId: 1, at: 1, isFullScore: false, html: miss },
      { userId: 1, at: 2, isFullScore: true, html: '<p>Well done</p>' },
      { userId: 2, at: 1, isFullScore: false, html: '<li>❌ sorts</li>' },
      { userId: 2, at: 2, isFullScore: false, html: '<li>❌ sorts</li>' },
      // On perfect work too, so it isn't about losing points
      { userId: 1, at: 1, isFullScore: false, html: '<p>Well done</p>' },
      { userId: 2, at: 1, isFullScore: false, html: '<p>Well done</p>' },
    ]);
    expect(themes).toEqual([
      { text: 'sorts', students: 2, attempts: 3, unresolved: 1 },
    ]);
  });
});
