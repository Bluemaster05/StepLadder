import {
  activityOf,
  type AnalyticsStudent,
  type AssignmentNumbers,
} from './assignmentAnalytics';
import {
  type AnalyticsAssignmentDto,
  type CourseAnalyticsDto,
  type CourseStudentDto,
  StudentFlagEnum,
  StudentProgressEnum,
} from './dto/analytics.dto';
import type { LocalClock } from './localTime';
import { correlate, percentDistribution, round1, sum } from './stats';
import { type AttemptRow, toPercent } from './studentWork';

/** What a course needs to keep of each assignment once its rows are let go. */
export interface AssignmentResult {
  assignment: AnalyticsAssignmentDto;
  numbers: AssignmentNumbers;
  attempts: Pick<AttemptRow, 'at' | 'userId'>[];
  completions: number[];
}

const isPresent = <T>(value: T | null | undefined): value is T => value != null;

/** The newest grade against the average of the ones before it. */
function trendOf(percents: readonly number[]): number | null {
  if (percents.length < 2) return null;
  const earlier = percents.slice(0, -1);
  return round1(percents[percents.length - 1] - sum(earlier) / earlier.length);
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** An assignment due longer ago than this no longer says who needs help now. */
const CURRENT_DAYS = 14;
const LOW_PERCENT = 60;

const isCurrent = ({ assignment }: AssignmentResult, now: number): boolean =>
  assignment.dueDate === null ||
  assignment.dueDate.getTime() > now - CURRENT_DAYS * DAY_MS;

const isDue = (
  { assignment }: Pick<AssignmentResult, 'assignment'>,
  now: number,
): boolean =>
  assignment.dueDate !== null && assignment.dueDate.getTime() <= now;

function courseStudent(
  student: AnalyticsStudent,
  index: number,
  results: readonly AssignmentResult[],
  now: number,
): CourseStudentDto {
  // Every assignment lists the same students in the same order
  const rows = results.map((r) => r.numbers.students[index]);
  // Work still under way scores low for being unfinished, so it counts once it is due
  const settled = rows.filter(
    (row, i) =>
      row.progress === StudentProgressEnum.FINISHED || isDue(results[i], now),
  );
  const graded = rows.flatMap((row, i) =>
    !settled.includes(row) ||
    row.points === null ||
    results[i].numbers.totalPoints === 0
      ? []
      : [{ points: row.points, possible: results[i].numbers.totalPoints }],
  );
  const minutes = rows.map((r) => r.minutes).filter(isPresent);
  const active = rows.map((r) => r.lastActiveAt?.getTime()).filter(isPresent);
  const percent =
    graded.length > 0
      ? toPercent(
          sum(graded.map((g) => g.points)),
          sum(graded.map((g) => g.possible)),
        )
      : null;
  const flags = new Set<StudentFlagEnum>(
    rows.flatMap((r, i) =>
      isCurrent(results[i], now)
        ? r.flags.filter((flag) => flag !== StudentFlagEnum.LOW_GRADE)
        : [],
    ),
  );
  if (percent !== null && percent < LOW_PERCENT) {
    flags.add(StudentFlagEnum.LOW_GRADE);
  }
  return {
    ...student,
    percent,
    trend: trendOf(settled.map((r) => r.percent).filter(isPresent)),
    minutes: minutes.length > 0 ? round1(sum(minutes)) : null,
    finishedCount: rows.filter(
      (r) => r.progress === StudentProgressEnum.FINISHED,
    ).length,
    lastActiveAt: active.length > 0 ? new Date(Math.max(...active)) : null,
    flags: Object.values(StudentFlagEnum).filter((flag) => flags.has(flag)),
    cells: rows.map(({ progress, percent, minutes }) => ({
      progress,
      percent,
      minutes,
    })),
  };
}

export function analyzeCourse(
  students: readonly AnalyticsStudent[],
  results: readonly AssignmentResult[],
  clock: LocalClock,
  now: number,
): Omit<CourseAnalyticsDto, 'courseId' | 'courseTitle'> {
  const rows = students.map((s, i) => courseStudent(s, i, results, now));
  return {
    studentCount: students.length,
    totalAttempts: sum(results.map((r) => r.numbers.totalAttempts)),
    grades: percentDistribution(rows.map((r) => r.percent).filter(isPresent)),
    assignments: results.map(({ assignment, numbers }) => ({
      id: assignment.id,
      title: assignment.title,
      dueDate: assignment.dueDate,
      totalPoints: numbers.totalPoints,
      stepCount: numbers.steps.length,
      startedCount: numbers.startedCount,
      finishedCount: numbers.finishedCount,
      onTimeCount: numbers.onTimeCount,
      totalAttempts: numbers.totalAttempts,
      flaggedCount: numbers.students.filter((s) =>
        s.flags.some((flag) => flag !== StudentFlagEnum.LATE),
      ).length,
      grades: (isDue({ assignment }, now)
        ? numbers.grades
        : numbers.finishedGrades
      ).summary,
      minutes: numbers.minutes,
    })),
    students: rows,
    activity: activityOf(
      results.flatMap((r) => r.attempts),
      results.flatMap((r) => r.completions),
      clock,
    ),
    minutesVsGrade: correlate(
      rows.flatMap((r): [number, number][] =>
        r.minutes === null || r.percent === null
          ? []
          : [[r.minutes, r.percent]],
      ),
    ),
  };
}
