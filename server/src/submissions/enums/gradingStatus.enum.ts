export enum GradingStatusEnum {
  /** Autograde job is waiting in the queue for a worker. */
  QUEUED = 'QUEUED',
  /** A worker has picked up the autograde job and is running the grader. */
  RUNNING = 'RUNNING',
  /** Manually graded step waiting on a teacher or TA. */
  AWAITING_REVIEW = 'AWAITING_REVIEW',
  /** A grade has been recorded (by the autograder or a teacher/TA). */
  GRADED = 'GRADED',
  /** Grading failed; see Submission.gradingError. No grade is recorded. */
  ERROR = 'ERROR',
}

/** Statuses that block the student from submitting another attempt. */
export const IN_PROGRESS_GRADING_STATUSES = [
  GradingStatusEnum.QUEUED,
  GradingStatusEnum.RUNNING,
  GradingStatusEnum.AWAITING_REVIEW,
];

/** Statuses that will not change without a teacher/TA acting. Clients can stop polling. */
export const FINAL_GRADING_STATUSES = [
  GradingStatusEnum.GRADED,
  GradingStatusEnum.ERROR,
];
