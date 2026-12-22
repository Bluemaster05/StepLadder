import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { type EntityManager } from '@mikro-orm/postgresql';
import { JobRunner, scheduledJobsEnabled } from './jobRunner.service';
import { type JobDefinition } from './jobDefinition';
import { type NotificationsService } from '../notifications/notifications.service';

describe('JobRunner.tick', () => {
  const em = {} as EntityManager;
  const notifications = {
    notifyJobFailed: vi.fn(),
  } as unknown as NotificationsService;
  const job: JobDefinition = {
    key: 'probe',
    name: 'Probe',
    description: '',
    defaultEveryMinutes: 60,
    run: () => Promise.resolve({}),
  };
  const saved = process.env.SCHEDULED_JOBS;

  afterEach(() => {
    process.env.SCHEDULED_JOBS = saved;
    vi.restoreAllMocks();
  });

  it('does nothing when SCHEDULED_JOBS=off', async () => {
    process.env.SCHEDULED_JOBS = 'off';
    expect(scheduledJobsEnabled()).toBe(false);
    const runner = new JobRunner(em, [job], notifications);
    const runDueJobs = vi.spyOn(runner, 'runDueJobs');
    await runner.tick();
    expect(runDueJobs).not.toHaveBeenCalled();
  });

  it('skips a tick while the last one is still running', async () => {
    process.env.SCHEDULED_JOBS = 'on';
    const runner = new JobRunner(em, [job], notifications);
    let finish!: () => void;
    const runDueJobs = vi
      .spyOn(runner, 'runDueJobs')
      .mockImplementation(() => new Promise<void>((r) => (finish = r)));

    const first = runner.tick();
    await runner.tick();
    finish();
    await first;
    expect(runDueJobs).toHaveBeenCalledTimes(1);

    // And runs again once it has finished
    runDueJobs.mockResolvedValueOnce();
    await runner.tick();
    expect(runDueJobs).toHaveBeenCalledTimes(2);
  });

  it('keeps ticking after a check fails', async () => {
    process.env.SCHEDULED_JOBS = 'on';
    const runner = new JobRunner(em, [job], notifications);
    const runDueJobs = vi
      .spyOn(runner, 'runDueJobs')
      .mockRejectedValueOnce(new Error('db down'))
      .mockResolvedValueOnce();
    await expect(runner.tick()).resolves.toBeUndefined();
    await runner.tick();
    expect(runDueJobs).toHaveBeenCalledTimes(2);
  });

  it('starts nothing once shutdown begins', async () => {
    process.env.SCHEDULED_JOBS = 'on';
    const runner = new JobRunner(em, [job], notifications);
    const runDueJobs = vi.spyOn(runner, 'runDueJobs');
    await runner.beforeApplicationShutdown();

    await runner.tick();
    expect(runDueJobs).not.toHaveBeenCalled();
    await expect(
      runner.runNow('probe', { id: 1, email: 'a@b.c', roles: [] }),
    ).rejects.toThrow(ServiceUnavailableException);
  });

  it('finds jobs by key', () => {
    const runner = new JobRunner(em, [job], notifications);
    expect(runner.definition('probe')).toBe(job);
    expect(() => runner.definition('nope')).toThrow(NotFoundException);
  });
});
