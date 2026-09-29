import { UnrecoverableError } from 'bullmq';

/**
 * The job doesn't belong to a submission that is waiting to be graded: it was already
 * graded, the file doesn't match, or the job came from another environment sharing Redis.
 * The worker drops it without touching the database, and BullMQ doesn't retry it.
 */
export class StaleGradingJobError extends UnrecoverableError {
  constructor(message: string) {
    super(message);
    this.name = 'StaleGradingJobError';
  }
}

/**
 * A grading failure whose message is safe to store on the submission and show
 * to students, teachers and TAs. Anything else thrown during grading is
 * recorded with a generic reason so internal details don't leak.
 */
export class GradingError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'GradingError';
  }
}

export function toGradingErrorReason(err: unknown): string {
  if (err instanceof GradingError) {
    return err.message;
  }
  return 'An unexpected error occurred while grading';
}
