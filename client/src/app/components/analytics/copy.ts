import type { InsightDto, StepState, StepStatsDto, StudentFlag, StudentProgress } from '@/lib/api/analytics.api';
import { formatPercent, plural, stepName } from './types';

/**
 * The words on the analytics pages, in one place. Chart titles, what the "i" buttons say,
 * empty states and the findings.
 */

// COPY-AUDIT: claude-opus
export const STATE_LABEL: Record<StepState, string> = {
  COMPLETED: 'Completed',
  WAITING: 'Waiting for a grade',
  IN_PROGRESS: 'In progress',
  OPENED: 'Opened',
  NOT_STARTED: 'Not opened',
};

// COPY-AUDIT: claude-opus
export const PROGRESS_LABEL: Record<StudentProgress, string> = {
  FINISHED: 'Finished',
  IN_PROGRESS: 'In progress',
  NOT_STARTED: 'Not started',
};

// COPY-AUDIT: claude-opus
export const FLAG_LABEL: Record<StudentFlag, string> = {
  STUCK: 'Stuck',
  INACTIVE: 'Inactive',
  NOT_STARTED: 'Not started',
  LOW_GRADE: 'Low grade',
  LATE: 'Late',
};

// COPY-AUDIT: claude-opus
export const FLAG_REASON: Record<StudentFlag, string> = {
  STUCK: '3 or more attempts on a step without completing it',
  INACTIVE: 'No activity for 7 days with steps left',
  NOT_STARTED: 'Due within 3 days or overdue',
  LOW_GRADE: 'Below 60%, or far below the class average',
  LATE: 'Worked past the due date',
};

// COPY-AUDIT: claude-opus
export const TEXT = {
  // Numbers across the top
  averageGrade: 'Average grade',
  finished: 'Finished',
  onTime: 'On time',
  typicalTime: 'Median time',
  typicalTimeInfo: 'Active time across all steps, for students who finished.',
  attempts: 'Attempts',
  needAttention: 'Need attention',
  needAttentionInfo: 'Students who are stuck, inactive, not started or have a low grade.',

  // Findings
  findings: 'Findings',
  noFindings: 'No unusual patterns.',

  // Grades
  gradeSpread: 'Grade distribution',
  gradeSpreadInfo: 'The curve is a normal distribution with the same average and spread.',
  finishedOnly: 'Finished',
  everyoneGraded: 'All graded',
  noGrades: 'No grades yet',
  stdDevInfo: 'How far grades typically fall from the average.',
  middleHalf: 'Middle 50%',
  gradesByStep: 'Grades by step',
  gradesByStepInfo: 'The box is the middle 50% of students, the line is the median and the dot is the average.',

  // Where students are
  progressByStep: 'Progress by step',

  // Steps
  stepNumbers: 'Step details',
  firstTryInfo: 'Completed on the first attempt.',
  fitInfo:
    'How closely this step’s grades follow grades on the other steps. Near 0 can mean an unclear step or a grader problem.',
  effortVsGrade: 'Time and grade by step',
  effortVsGradeInfo: 'Steps at the bottom right take the longest and score the lowest.',

  // Time
  timeByStep: 'Time by step',
  timeByStepInfo:
    'Active time until the step was completed. Estimated from submission times when tracking data is missing.',
  timeVsPoints: 'Share of time and points',
  timeVsPointsInfo: 'Median time on each step next to the points it is worth.',
  noTimes: 'No time data yet',
  submissionsOverTime: 'Submissions over time',
  whenTheyWork: 'Submissions by day and hour',
  noSubmissions: 'No submissions yet',
  whatGoesWithGrades: 'Grade patterns',
  whatGoesWithGradesInfo: 'Finished students only. A pattern does not prove a cause.',
  leadAxis: 'Start before due date',
  minutesAxis: 'Active time',
  attemptsAxis: 'Attempts',

  // Students
  students: 'Students',
  timeline: 'Submission timeline',
  timelineInfo: 'Filled marks completed the step.',

  // One step
  firstVsKept: 'First attempt and final grade',
  attemptsNeeded: 'Attempts to complete',
  attemptsNeededInfo: 'Students who have not completed the step are counted at their latest attempt.',
  doRetriesHelp: 'Results by attempt',
  doRetriesHelpInfo: 'Average grade is for the students who made that attempt.',
  timeSpent: 'Time to complete',
  commonMistakes: 'Common feedback on lost points',
  commonMistakesInfo:
    'Feedback given to at least 2 students. “Still open” counts students whose latest attempt has it.',
  noMistakes: 'No repeated feedback',
  gradingErrors: 'Grading errors',
  noErrors: 'No grading errors',
  retryPace: 'Median time to retry',
  quickRetries: 'Quick retries',
  quickRetriesInfo: 'Submitted within 2 minutes of the last result.',
  gradingWait: 'Median wait for a grade',
  notScored: 'Students mark this step as done, so it has no attempts or grades.',

  // The course
  gradesByAssignment: 'Grades by assignment',
  assignmentNumbers: 'Assignment details',
  completionByAssignment: 'Progress by assignment',
  timeByAssignment: 'Time by assignment',
  gradebook: 'Grades by student',
  trendInfo: 'Latest grade compared with the average of earlier assignments, in percentage points.',
  courseGradeInfo: 'Points earned out of points possible on graded assignments that are finished or due.',
  timeVsGrade: 'Time and grade',

  // Nothing to show
  noStudents: 'No students enrolled',
  noSteps: 'No published steps',
  noAssignments: 'No published assignments',
  noMatches: 'No students match your filters.',
};

// COPY-AUDIT: claude-opus
/** What a finding says: a few words, then the numbers behind it. */
export function insightText(insight: InsightDto, steps: StepStatsDto[]): { title: string; detail: string } {
  const step = steps.find((s) => s.stepId === insight.stepId);
  const name = step ? stepName(step) : '';
  const { value } = insight;
  const compare = insight.compare ?? 0;
  switch (insight.kind) {
    case 'BOTTLENECK':
      return {
        title: `Students stop at ${name}`,
        detail: `${value} of ${plural(compare, 'unfinished student')} last worked here`,
      };
    case 'STUCK':
      return {
        title: `${plural(value, 'student')} stuck on ${name}`,
        detail: '3 or more attempts without completing it',
      };
    case 'HARDEST':
      return {
        title: `${name} has the lowest grades`,
        detail: `${formatPercent(value)} average, ${formatPercent(compare)} on other steps`,
      };
    case 'TIME_SINK':
      return {
        title: `${name} takes the most time`,
        detail: `${formatPercent(value)} of the time for ${formatPercent(compare)} of the points`,
      };
    case 'MANY_ATTEMPTS':
      return { title: `${name} takes the most attempts`, detail: `${value} per student on average` };
    case 'GRADING_ERRORS':
      return {
        title: `Grading fails on ${name}`,
        detail: `${formatPercent(value)} of attempts ended in a grading error`,
      };
    case 'WEAK_SIGNAL':
      return {
        title: `${name} doesn’t match other grades`,
        detail: 'Strong students score no better here. Check the instructions and grader',
      };
    case 'LAST_DAY_RUSH':
      return { title: 'Most work happens late', detail: `${formatPercent(value)} of attempts came in the last 24 hours` };
    case 'EARLY_START':
      return { title: 'Early starters score higher', detail: `Correlation of ${value} between start time and grade` };
    case 'REVISITED':
      return {
        title: `Students return to ${name}`,
        detail: `${plural(value, 'student')} reopened it after completing it`,
      };
    case 'EASY':
      return { title: `${name} is quick to pass`, detail: `${formatPercent(value)} completed it on the first attempt` };
  }
}

// COPY-AUDIT: claude-opus
/** The shape of a set of grades in a word or two. */
export function shapeText(skew: number | null): string {
  if (skew === null) return '—';
  if (skew <= -1) return 'Long low tail';
  if (skew <= -0.5) return 'Some low grades';
  if (skew >= 1) return 'Long high tail';
  if (skew >= 0.5) return 'Some high grades';
  return 'Balanced';
}

// COPY-AUDIT: claude-opus
/** What a correlation amounts to. */
export function correlationText(r: number | null): string {
  if (r === null) return 'Not enough students';
  const size = Math.abs(r);
  const strength = size >= 0.6 ? 'Strong' : size >= 0.3 ? 'Moderate' : size >= 0.15 ? 'Weak' : null;
  return strength ? `${strength} ${r > 0 ? 'positive' : 'negative'} link (r = ${r})` : `No clear link (r = ${r})`;
}
