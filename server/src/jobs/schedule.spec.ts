import { cronScheduleError, nextRunAfter, upcomingRuns } from './schedule';

describe('job schedules', () => {
  const from = new Date('2026-10-23T12:00:00Z');

  it('runs an interval schedule everyMinutes after the last time', () => {
    expect(nextRunAfter({ everyMinutes: 90 }, from)).toEqual(
      new Date('2026-10-23T13:30:00Z'),
    );
  });

  it('runs a cron schedule at the next matching time in its timezone', () => {
    // 3 PM in Chicago is 20:00 UTC during daylight saving time
    const schedule = {
      everyMinutes: 60,
      cron: '0 15 * * *',
      timezone: 'America/Chicago',
    };
    expect(nextRunAfter(schedule, from)).toEqual(
      new Date('2026-10-23T20:00:00Z'),
    );
    expect(upcomingRuns(schedule, nextRunAfter(schedule, from), 3)).toEqual([
      new Date('2026-10-23T20:00:00Z'),
      new Date('2026-10-24T20:00:00Z'),
      new Date('2026-10-25T20:00:00Z'),
    ]);
  });

  it('treats a cron schedule without a timezone as UTC', () => {
    expect(
      nextRunAfter(
        { everyMinutes: 60, cron: '0 15 * * *', timezone: null },
        from,
      ),
    ).toEqual(new Date('2026-10-23T15:00:00Z'));
  });

  describe('cronScheduleError', () => {
    it('accepts a valid schedule', () => {
      expect(
        cronScheduleError('0 15 * * *', 'America/Chicago', from),
      ).toBeNull();
      expect(cronScheduleError('*/15 * * * *', 'UTC', from)).toBeNull();
    });

    it('wants exactly 5 fields', () => {
      expect(cronScheduleError('0 15 * *', 'UTC', from)).toContain('5 fields');
      expect(cronScheduleError('0 0 15 * * *', 'UTC', from)).toContain(
        '5 fields',
      );
    });

    it('rejects an invalid expression', () => {
      expect(cronScheduleError('0 25 * * *', 'UTC', from)).toContain(
        "isn't valid",
      );
    });

    it('rejects an unknown timezone', () => {
      expect(cronScheduleError('0 15 * * *', 'Mars/Olympus', from)).toBe(
        '"Mars/Olympus" isn\'t a timezone.',
      );
    });

    it('rejects a schedule that never runs', () => {
      expect(cronScheduleError('0 0 30 2 *', 'UTC', from)).toBe(
        'That cron expression never runs.',
      );
    });

    it('rejects a schedule more often than every 15 minutes', () => {
      expect(cronScheduleError('*/5 * * * *', 'UTC', from)).toContain(
        'every 15 minutes',
      );
      // Uneven gaps count too: 0 and 10 past are 10 minutes apart
      expect(cronScheduleError('0,10 * * * *', 'UTC', from)).toContain(
        'every 15 minutes',
      );
    });
  });
});
