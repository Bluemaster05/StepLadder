import type { CSSProperties } from 'react';
import type {
  NumberSummaryDto,
  StepStatsDto,
  StepState,
  StudentFlag,
} from '@/lib/api/analytics.api';

export type { StepState, StudentFlag };

/** 44 min, 2h 26m, 12h. Under a minute reads as such instead of 0. */
export function formatMinutes(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return '—';
  if (minutes === 0) return '0';
  if (minutes < 1) return '<1 min';
  const whole = Math.round(minutes);
  if (whole < 60) return `${whole} min`;
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  if (hours >= 10 || rest === 0) return `${Math.round(whole / 60)}h`;
  return `${hours}h ${rest}m`;
}

/** Longer spans, for waits: minutes up to an hour, then hours, then days. */
export function formatWait(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return '—';
  const days = minutes / (60 * 24);
  return days >= 2 ? `${Math.round(days)} days` : formatMinutes(minutes);
}

export function formatPercent(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : `${Math.round(value)}%`;
}

export function formatNumber(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : String(Math.round(value * 10) / 10);
}

export function formatDay(date: string | Date): string {
  // A bare date is midnight UTC, which is the day before in the Americas
  const isBare = typeof date === 'string' && date.length === 10;
  return new Date(date).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    timeZone: isBare ? 'UTC' : undefined,
  });
}

export function formatMoment(date: string | null): string {
  if (!date) return '—';
  return new Date(date).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function plural(count: number, noun: string, many = `${noun}s`): string {
  return `${count} ${count === 1 ? noun : many}`;
}

export const share = (part: number, whole: number): number => (whole > 0 ? (part / whole) * 100 : 0);

export function stepName(step: Pick<StepStatsDto, 'number' | 'title'>): string {
  return step.title || `Step ${step.number}`;
}

/** "3. Regular expressions" */
export function stepLabel(step: Pick<StepStatsDto, 'number' | 'title'>): string {
  return step.title ? `${step.number}. ${step.title}` : `Step ${step.number}`;
}

/** Handing in late is worth showing, but it isn't something to follow up on by itself. */
export const needsAttention = (flags: StudentFlag[]): boolean => flags.some((flag) => flag !== 'LATE');

/** How dark a heatmap cell is, for the styles that read `--heat`. */
export function heatStyle(percent: number): CSSProperties {
  const style: CSSProperties & Record<'--heat', string> = { '--heat': `${Math.round(percent)}%` };
  return style;
}

/** Below this many values a curve or a box says more about the drawing than the class. */
export const MIN_FOR_SHAPE = 5;

/**
 * The height of the bell curve at `x`, as how many of the `count` values a bar `width` wide
 * would hold there if they followed it.
 */
export function bellCurve(
  { mean, stdDev, count }: Pick<NumberSummaryDto, 'mean' | 'stdDev' | 'count'>,
  width: number,
  x: number
): number {
  if (stdDev === 0) return 0;
  const z = (x - mean) / stdDev;
  return ((count * width) / (stdDev * Math.sqrt(2 * Math.PI))) * Math.exp(-(z * z) / 2);
}

/** The next round number at or above `value`, for the top of a scale. */
export function niceCeiling(value: number): number {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 1.5, 2, 3, 4, 5, 6, 8, 10].find((s) => s * power >= value - 1e-9) ?? 10;
  return step * power;
}

/** Like niceCeiling, but halves and quarters of it are round minutes and hours. */
export function niceMinutes(value: number): number {
  const stops = [4, 10, 20, 40, 60, 120, 180, 240, 360, 480, 720, 960, 1440];
  return stops.find((stop) => stop >= value) ?? Math.ceil(value / 1440) * 1440;
}
