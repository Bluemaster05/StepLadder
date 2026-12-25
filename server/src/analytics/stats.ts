/** Plain statistics for the analytics pages. Everything here works on already loaded numbers. */

export interface NumberSummary {
  count: number;
  mean: number;
  median: number;
  /** Of the whole class, not a sample of it. */
  stdDev: number;
  min: number;
  q1: number;
  q3: number;
  max: number;
  /** Below zero: a tail of low values. Null when it can't be worked out. */
  skew: number | null;
}

export const round1 = (value: number): number => Math.round(value * 10) / 10;
export const round2 = (value: number): number => Math.round(value * 100) / 100;

export const sum = (values: readonly number[]): number =>
  values.reduce((total, value) => total + value, 0);

/** A percentile of sorted values, between two of them when it falls there. */
export function quantile(sorted: readonly number[], fraction: number): number {
  const position = (sorted.length - 1) * fraction;
  const below = Math.floor(position);
  const above = Math.ceil(position);
  return sorted[below] + (sorted[above] - sorted[below]) * (position - below);
}

export function summarize(values: readonly number[]): NumberSummary | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const count = sorted.length;
  const mean = sum(sorted) / count;
  const stdDev = Math.sqrt(sum(sorted.map((v) => (v - mean) ** 2)) / count);
  const skew =
    count >= 3 && stdDev > 0
      ? sum(sorted.map((v) => ((v - mean) / stdDev) ** 3)) / count
      : null;
  return {
    count,
    mean: round1(mean),
    median: round1(quantile(sorted, 0.5)),
    stdDev: round1(stdDev),
    min: round1(sorted[0]),
    q1: round1(quantile(sorted, 0.25)),
    q3: round1(quantile(sorted, 0.75)),
    max: round1(sorted[count - 1]),
    skew: skew === null ? null : round2(skew),
  };
}

export interface Distribution {
  summary: NumberSummary | null;
  /** How many in each tenth: 0-9%, 10-19%, up to 90-100%. */
  bins: number[];
}

const PERCENT_BINS = 10;

/** Percentages as a histogram. Extra credit past 100% counts in the last bar. */
export function percentDistribution(percents: readonly number[]): Distribution {
  const bins = Array.from({ length: PERCENT_BINS }, () => 0);
  for (const percent of percents) {
    const bin = Math.floor((percent / 100) * PERCENT_BINS);
    bins[Math.min(PERCENT_BINS - 1, Math.max(0, bin))] += 1;
  }
  return { summary: summarize(percents), bins };
}

export interface RangeBin {
  from: number;
  /** Null on the last bar when it takes everything above. */
  to: number | null;
  count: number;
}

const NICE_WIDTHS = [1, 2, 5, 10, 15, 20, 30, 60, 120, 240, 480, 960];
const MAX_RANGE_BINS = 12;

/**
 * Minutes as a histogram with round bar widths. The scale stops just past the 95th percentile
 * and the last bar takes the rest, so one very long sitting doesn't squash everyone else.
 */
export function minutesHistogram(minutes: readonly number[]): RangeBin[] {
  if (minutes.length === 0) return [];
  const sorted = [...minutes].sort((a, b) => a - b);
  const reach = Math.max(1, quantile(sorted, 0.95));
  const width =
    NICE_WIDTHS.find((w) => reach / w <= MAX_RANGE_BINS - 1) ??
    Math.ceil(reach / (MAX_RANGE_BINS - 1));
  const count = Math.floor(reach / width) + 1;
  const isCut = sorted[sorted.length - 1] >= count * width;
  const bins = Array.from(
    { length: isCut ? count + 1 : count },
    (_, i): RangeBin => ({
      from: i * width,
      to: isCut && i === count ? null : (i + 1) * width,
      count: 0,
    }),
  );
  for (const value of sorted) {
    bins[Math.min(bins.length - 1, Math.floor(value / width))].count += 1;
  }
  return bins;
}

export interface Correlation {
  /** Pearson's r, from -1 to 1. Null with too few pairs or when one side never varies. */
  r: number | null;
  count: number;
}

export const MIN_CORRELATION_PAIRS = 8;

export function correlate(pairs: readonly [number, number][]): Correlation {
  const count = pairs.length;
  if (count < MIN_CORRELATION_PAIRS) return { r: null, count };
  const meanX = sum(pairs.map(([x]) => x)) / count;
  const meanY = sum(pairs.map(([, y]) => y)) / count;
  const varX = sum(pairs.map(([x]) => (x - meanX) ** 2));
  const varY = sum(pairs.map(([, y]) => (y - meanY) ** 2));
  if (varX === 0 || varY === 0) return { r: null, count };
  const shared = sum(pairs.map(([x, y]) => (x - meanX) * (y - meanY)));
  return { r: round2(shared / Math.sqrt(varX * varY)), count };
}
