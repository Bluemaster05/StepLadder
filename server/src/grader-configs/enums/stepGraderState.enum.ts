/** Where a step's grader stands with the grader check (see graderCheck.ts). */
export enum StepGraderStateEnum {
  /** Never passed: submissions wait until it does. */
  NOT_CHECKED = 'NOT_CHECKED',
  /** Passed: each submission is graded in a container of its own. */
  READY = 'READY',
  /** Changed since it passed: submissions wait until it passes again. */
  WAITING = 'WAITING',
  /**
   * The teacher chose to run student code in the grader's container (Step.singleContainer):
   * submissions are graded without a check, and student code can change its own score.
   */
  SINGLE_CONTAINER = 'SINGLE_CONTAINER',
}
