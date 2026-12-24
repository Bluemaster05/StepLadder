const MINUTE = 60;
const HOUR = 60 * MINUTE;
const BUCKET_SECONDS = [
  MINUTE,
  5 * MINUTE,
  15 * MINUTE,
  HOUR,
  2 * HOUR,
  8 * HOUR,
  24 * HOUR,
  7 * 24 * HOUR,
];
const MAX_BUCKETS = 100;
// The longest range a chart can cover
export const MAX_RANGE_DAYS = 366;

/** The shortest chart interval that covers the range in at most about 100 points. */
export function bucketSecondsFor(from: Date, to: Date): number {
  const seconds = (to.getTime() - from.getTime()) / 1000;
  return (
    BUCKET_SECONDS.find((size) => seconds / size <= MAX_BUCKETS) ??
    BUCKET_SECONDS[BUCKET_SECONDS.length - 1]
  );
}

/** Every interval start in the range, so quiet times show as gaps instead of being skipped. */
export function bucketStarts(from: Date, to: Date, seconds: number): Date[] {
  const size = seconds * 1000;
  const starts: Date[] = [];
  for (
    let at = Math.floor(from.getTime() / size) * size;
    at < to.getTime();
    at += size
  ) {
    starts.push(new Date(at));
  }
  return starts;
}
