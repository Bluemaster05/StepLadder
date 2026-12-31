import type { Submission } from './entities/submission.entity';

/**
 * A submission waiting for its step's grader to pass the grader check uses no attempt, so
 * waiting never costs the student one or finishes the step. The attempt counts once the
 * submission is graded, by the autograder or by hand. Both need submission.solution loaded.
 */
export function holdAttempt(submission: Submission): void {
  if (submission.isOnHold) return;
  submission.isOnHold = true;
  const { solution } = submission;
  solution.attempts = Math.max(0, solution.attempts - 1);
}

/** The wait is over: count the attempt that holdAttempt left out. */
export function endHold(submission: Submission): void {
  if (!submission.isOnHold) return;
  submission.isOnHold = false;
  submission.solution.attempts += 1;
}
