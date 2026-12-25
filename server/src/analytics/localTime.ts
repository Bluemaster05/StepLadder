import { BadRequestException } from '@nestjs/common';

const HOUR_MS = 60 * 60 * 1000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export interface LocalTime {
  /** YYYY-MM-DD */
  date: string;
  /** 0 is Sunday */
  weekday: number;
  hour: number;
}

export type LocalClock = (at: number) => LocalTime;

/**
 * Turns moments into the reader's own day and hour. Formatting is slow, so each quarter hour
 * is worked out once however many submissions it holds.
 */
export function localClock(timeZone: string): LocalClock {
  let format: Intl.DateTimeFormat;
  try {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    });
  } catch {
    throw new BadRequestException('timeZone is not a known time zone');
  }
  // Quarter hours, because some zones are 30 or 45 minutes off
  const slotMs = HOUR_MS / 4;
  const seen = new Map<number, LocalTime>();
  return (at) => {
    const slot = Math.floor(at / slotMs);
    let local = seen.get(slot);
    if (!local) {
      const parts = new Map(
        format.formatToParts(slot * slotMs).map((p) => [p.type, p.value]),
      );
      local = {
        date: `${parts.get('year')}-${parts.get('month')}-${parts.get('day')}`,
        weekday: WEEKDAYS.indexOf(parts.get('weekday') ?? 'Sun'),
        hour: Number(parts.get('hour')),
      };
      seen.set(slot, local);
    }
    return local;
  };
}

/** Counts of moments by weekday (rows, Sunday first) and hour (columns). */
export function weekHeatmap(
  moments: readonly number[],
  clock: LocalClock,
): number[][] {
  const grid = WEEKDAYS.map(() => Array.from({ length: 24 }, () => 0));
  for (const at of moments) {
    const { weekday, hour } = clock(at);
    grid[weekday][hour] += 1;
  }
  return grid;
}

/** Dates from one day to another, both included, `stepDays` apart. */
export function datesBetween(
  first: string,
  last: string,
  stepDays = 1,
): string[] {
  const dates: string[] = [];
  const end = Date.parse(last);
  for (
    let day = Date.parse(first);
    day <= end;
    day += stepDays * 24 * HOUR_MS
  ) {
    dates.push(new Date(day).toISOString().slice(0, 10));
  }
  return dates;
}
