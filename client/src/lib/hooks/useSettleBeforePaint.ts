'use client';

import { useLayoutEffect, useReducer } from 'react';
import { flushSync } from 'react-dom';

/** Loads that start other loads, e.g. a check of who may open the page, take a round each. */
const ROUNDS = 4;
/** More than enough for the promises around an answer that's already here. */
const TICKS_PER_ROUND = 50;

/**
 * Shows data that was fetched ahead in the first frame of a page. Pages start loading after they
 * render, so the browser could paint them without data even when the answer was already here.
 * This gives those answers a chance to arrive first. It never waits for the network.
 */
export function useSettleBeforePaint(pathname: string): void {
  const [, flush] = useReducer((count: number) => count + 1, 0);

  useLayoutEffect(() => {
    let cancelled = false;
    const settle = async () => {
      for (let round = 0; round < ROUNDS; round++) {
        // Runs the page's effects, then renders what they set
        flushSync(flush);
        for (let tick = 0; tick < TICKS_PER_ROUND; tick++) await null;
        if (cancelled) return;
      }
      flushSync(flush);
    };
    // Not inside this effect, where React can't flush
    queueMicrotask(() => {
      if (!cancelled) void settle();
    });
    return () => {
      cancelled = true;
    };
  }, [pathname]);
}
