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
