import type { InsightDto, StepState, StepStatsDto, StudentFlag, StudentProgress } from '@/lib/api/analytics.api';
import { formatPercent, plural, stepName } from './types';

/**
 * The words on the analytics pages, in one place. Chart titles, what the "i" buttons say,
 * empty states and the findings.
 */

export const STATE_LABEL: Record<StepState, string> = {
  COMPLETED: 'Completed',
  WAITING: 'Awaiting grade',
  IN_PROGRESS: 'In progress',
  OPENED: 'Opened',
  NOT_STARTED: 'Not opened',
};

export const PROGRESS_LABEL: Record<StudentProgress, string> = {
  FINISHED: 'Finished',
  IN_PROGRESS: 'In progress',
  NOT_STARTED: 'Not started',
};

export const FLAG_LABEL: Record<StudentFlag, string> = {
  STUCK: 'Stuck',
  INACTIVE: 'Inactive',
  NOT_STARTED: 'Not started',
  LOW_GRADE: 'Low grade',
  LATE: 'Late',
};

export const FLAG_REASON: Record<StudentFlag, string> = {
  STUCK: '3 or more attempts without completing a step.',
  INACTIVE: 'No activity for 7 days on unfinished work.',
  NOT_STARTED: 'Due within 3 days or overdue.',
  LOW_GRADE: 'Finished below 60%, or 1.5 standard deviations below the class average.',
  LATE: 'Active or submitted after the due date. Does not count toward Need attention.',
};

export const TEXT = {
  // Hiding what is about a single student
  hideFerpa: 'Hide FERPA data',
  showFerpa: 'Show FERPA data',
  hiddenValue: 'Hidden',
  searchHidden: 'Disabled while data is hidden',
  exportHidden: 'Show FERPA data to export CSV.',

  // Numbers across the top
  averageGrade: 'Average grade',
  finished: 'Finished',
  onTime: 'On time',
  typicalTime: 'Median time',
  typicalTimeInfo: 'Active time across all steps for finished students, excluding gaps over an hour.',
  attempts: 'Attempts',
  needAttention: 'Need attention',
  needAttentionInfo: 'Stuck, inactive, not started, or low grade. Late work alone is excluded.',

  // Findings
  findings: 'Findings',
  noFindings: 'No notable findings.',

  // Grades
  gradeSpread: 'Grade distribution',
  gradeSpreadInfo: 'Normal curve matched to the class average and standard deviation.',
  finishedOnly: 'Finished',
  everyoneGraded: 'All graded',
  noGrades: 'No grades yet',
  stdDevInfo: 'Typical distance of grades from the average.',
  middleHalf: 'Middle 50%',
  gradesByStep: 'Grades by step',
  gradesByStepInfo: 'Box shows the middle 50%, line is the median, dot is the average.',

  // Where students are
  progressByStep: 'Progress by step',

  // Steps
  stepNumbers: 'Step breakdown',
  firstTryInfo: 'Completed on the first attempt.',
  fitInfo:
    "Correlation between this step's grades and grades on other steps. Near 0 or negative may indicate unclear instructions or a grader issue.",
  effortVsGrade: 'Time and grade by step',
  effortVsGradeInfo: 'Steps at the bottom right take the longest and score the lowest.',

  // Time
  timeByStep: 'Time by step',
  timeByStepInfo:
    'Active time to complete the step, excluding gaps over an hour. Estimated from submission times when tracking data is unavailable.',
  timeVsPoints: 'Share of time and points',
  timeVsPointsInfo: "Each step's share of total median time compared with its share of points.",
  noTimes: 'No time data yet',
  submissionsOverTime: 'Submissions over time',
  whenTheyWork: 'Submissions by day and hour',
  noSubmissions: 'No submissions yet',
  whatGoesWithGrades: 'Grade patterns',
  whatGoesWithGradesInfo: 'Finished students only. Correlation does not imply causation.',
  leadAxis: 'Started before due',
  minutesAxis: 'Active time',
  attemptsAxis: 'Attempts',

  // Students
  students: 'Students',
  timeline: 'Submission timeline',
  timelineInfo: 'Filled circles indicate step completion.',

  // One step
  firstVsKept: 'First vs. final grade',
  attemptsNeeded: 'Attempts to complete',
  attemptsNeededInfo: 'Students who have not completed the step are counted at their current attempt count.',
  doRetriesHelp: 'Results by attempt',
  doRetriesHelpInfo: 'Average grade includes only students who made that attempt.',
  timeSpent: 'Time to complete',
  commonMistakes: 'Feedback on lost points',
  commonMistakesInfo:
    'Shown to 2 or more students. "Still open" counts students whose latest graded attempt still has this feedback.',
  noMistakes: 'No repeated feedback',
  gradingErrors: 'Grading errors',
  noErrors: 'No grading errors',
  retryPace: 'Median time to retry',
  quickRetries: 'Quick retries',
  quickRetriesInfo: 'Submitted again within 2 minutes of the previous result.',
  gradingWait: 'Median grading wait',
  notScored: 'This step is self-marked and has no submissions or grades.',

  // The course
  gradesByAssignment: 'Grades by assignment',
  assignmentNumbers: 'Assignment breakdown',
  completionByAssignment: 'Progress by assignment',
  timeByAssignment: 'Time by assignment',
  gradebook: 'Grades by student',
  trendInfo: 'Latest grade compared with the average of earlier assignments, in percentage points.',
  courseGradeInfo: 'Points earned out of possible points on finished or past-due graded assignments.',
  timeVsGrade: 'Time and grade',

  // Nothing to show
  noStudents: 'No students enrolled',
  noSteps: 'No published steps',
  noAssignments: 'No published assignments',
  noMatches: 'No matching students.',
};

/** What a finding says: a few words, then the numbers behind it. */
export function insightText(insight: InsightDto, steps: StepStatsDto[]): { title: string; detail: string } {
  const step = steps.find((s) => s.stepId === insight.stepId);
  const name = step ? stepName(step) : '';
  const { value } = insight;
  const compare = insight.compare ?? 0;
  switch (insight.kind) {
    case 'BOTTLENECK':
      return {
        title: `Students stall at ${name}`,
        detail: `${value} of ${plural(compare, 'unfinished student')} last worked here`,
      };
    case 'STUCK':
      return {
        title: `${plural(value, 'student')} stuck on ${name}`,
        detail: '3 or more attempts without completing the step',
      };
    case 'HARDEST':
      return {
        title: `Lowest grades on ${name}`,
        detail: `${formatPercent(value)} average vs. ${formatPercent(compare)} on other steps`,
      };
    case 'TIME_SINK':
      return {
        title: `Most time spent on ${name}`,
        detail: `${formatPercent(value)} of total time for ${formatPercent(compare)} of points`,
      };
    case 'MANY_ATTEMPTS':
      return { title: `Most attempts on ${name}`, detail: `${value} attempts per student on average` };
    case 'GRADING_ERRORS':
      return {
        title: `Grading errors on ${name}`,
        detail: `${formatPercent(value)} of attempts failed to grade`,
      };
    case 'WEAK_SIGNAL':
      return {
        title: `Low grade fit on ${name}`,
        detail: 'Scores do not track other steps; review instructions or grader',
      };
    case 'LAST_DAY_RUSH':
      return {
        title: 'Last-day submission rush',
        detail: `${formatPercent(value)} of attempts submitted in the final 24 hours`,
      };
    case 'EARLY_START':
      return { title: 'Early starters score higher', detail: `Start time correlates with grade (r = ${value})` };
    case 'REVISITED':
      return {
        title: `Students revisit ${name}`,
        detail: `${plural(value, 'student')} reopened it after completion`,
      };
    case 'EASY':
      return {
        title: `High first-try pass rate on ${name}`,
        detail: `${formatPercent(value)} completed on the first attempt`,
      };
  }
}

/** The shape of a set of grades in a word or two. */
export function shapeText(skew: number | null): string {
  if (skew === null) return '—';
  if (skew <= -1) return 'Strongly skewed low';
  if (skew <= -0.5) return 'Skewed low';
  if (skew >= 1) return 'Strongly skewed high';
  if (skew >= 0.5) return 'Skewed high';
  return 'Balanced';
}

/** What a correlation amounts to. */
export function correlationText(r: number | null): string {
  if (r === null) return 'Not enough data';
  const size = Math.abs(r);
  const strength = size >= 0.6 ? 'Strong' : size >= 0.3 ? 'Moderate' : size >= 0.15 ? 'Weak' : null;
  return strength
    ? `${strength} ${r > 0 ? 'positive' : 'negative'} correlation (r = ${r})`
    : `No clear correlation (r = ${r})`;
}
