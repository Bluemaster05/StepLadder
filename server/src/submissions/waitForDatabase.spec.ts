import { DelayedError } from 'bullmq';
import { describe, expect, it, vi } from 'vitest';
import { waitForDatabase } from './waitForDatabase';

const lost = Object.assign(new Error('connect ECONNREFUSED'), {
  code: 'ECONNREFUSED',
});

describe('waitForDatabase', () => {
  const job = { moveToDelayed: vi.fn(() => Promise.resolve()) };
  const failing = (err: Error) => () => Promise.reject(err);

  it('puts the job back when the database is gone', async () => {
    await expect(
      waitForDatabase(job, 'token', failing(lost)),
    ).rejects.toBeInstanceOf(DelayedError);
    expect(job.moveToDelayed).toHaveBeenCalledWith(expect.any(Number), 'token');
  });

  it('leaves other results alone', async () => {
    job.moveToDelayed.mockClear();
    const bug = new Error('bug');
    await expect(waitForDatabase(job, 'token', failing(bug))).rejects.toBe(bug);
    await expect(
      waitForDatabase(job, 'token', () => Promise.resolve(5)),
    ).resolves.toBe(5);
    expect(job.moveToDelayed).not.toHaveBeenCalled();
  });
});
