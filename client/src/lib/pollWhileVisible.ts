/**
 * Runs `load` now and then every `everyMs`, but not while the tab is hidden. Coming back to the
 * tab loads right away, and so does an answer that was fetched ahead: `load` resolves to whether
 * it was. `load` must handle its own failures. Returns how to stop.
 */
export function pollWhileVisible(load: () => Promise<boolean>, everyMs: number): () => void {
  let stopped = false;
  let inFlight = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const run = async () => {
    clearTimeout(timer);
    if (inFlight) return;
    inFlight = true;
    const wasFetchedAhead = await load();
    inFlight = false;
    if (!stopped) schedule(wasFetchedAhead ? 0 : everyMs);
  };
  const schedule = (delay: number) => {
    timer = setTimeout(() => {
      // Showing the tab again runs it
      if (!document.hidden) void run();
    }, delay);
  };
  const onVisible = () => {
    if (!document.hidden) void run();
  };

  document.addEventListener('visibilitychange', onVisible);
  void run();
  return () => {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisible);
  };
}
