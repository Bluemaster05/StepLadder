/** Where a step's grader stands with the grader check (see graderCheck.ts). */
export enum StepGraderStateEnum {
  /** Never passed: submissions share the grader's container. */
  NOT_CHECKED = 'NOT_CHECKED',
  /** Passed: each submission is graded in a container of its own. */
  READY = 'READY',
  /** Changed since it passed: submissions wait until it passes again. */
  WAITING = 'WAITING',
}
