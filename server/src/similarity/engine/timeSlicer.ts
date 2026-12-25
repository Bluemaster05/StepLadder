/** Longest the event loop is held before other work gets a turn. */
const SLICE_MS = 15;

/**
 * Lets a long calculation share the event loop. The worker that scans steps also runs
 * grading, and the API that compares two submissions also answers everyone else.
 *
 *   if (slicer.isDue()) await slicer.pause();
 */
export class TimeSlicer {
  private sliceStart = performance.now();

  isDue(): boolean {
    return performance.now() - this.sliceStart > SLICE_MS;
  }

  async pause(): Promise<void> {
    await new Promise<void>((resolve) => setImmediate(resolve));
    this.sliceStart = performance.now();
  }
}
