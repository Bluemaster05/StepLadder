/** Why a grading run happened. */
export enum GradingRunTriggerEnum {
  /** The student submitted. */
  SUBMISSION = 'SUBMISSION',
  /** A teacher or TA re-ran grading for a submission, e.g. after changing the grader. */
  REGRADE = 'REGRADE',
  /** The previous run's worker stopped mid-run and BullMQ handed the job to another worker. */
  RETRY_AFTER_CRASH = 'RETRY_AFTER_CRASH',
}
