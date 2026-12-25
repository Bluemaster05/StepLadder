import { DelayedError, type Job } from 'bullmq';
import { isDatabaseUnavailable } from '../common/functions/isUnavailable';

const RETRY_MS = 15_000;

/**
 * Do a job's work, putting the job back to run again soon if the database goes away. Failing
 * it instead would leave its row waiting forever, since the failure can't be saved either.
 */
export async function waitForDatabase<T>(
  job: Pick<Job, 'moveToDelayed'>,
  token: string | undefined,
  work: () => Promise<T>,
): Promise<T> {
  try {
    return await work();
  } catch (err) {
    if (!token || !isDatabaseUnavailable(err)) throw err;
    await job.moveToDelayed(Date.now() + RETRY_MS, token);
    throw new DelayedError();
  }
}
