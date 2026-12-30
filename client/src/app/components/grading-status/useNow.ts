'use client';

import { useEffect, useState } from 'react';

const TICK_MS = 1000;

/**
 * Current time, re-rendering every second while `ticking` is true.
 * Visual-only state, so presenters may use it for live timers.
 */
export function useNow(ticking: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!ticking) return;
    const tick = () => setNow(Date.now());
    // The time from before the ticking started is old by now
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, TICK_MS);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [ticking]);
  return now;
}

/**
 * Milliseconds left until `endsAt` (client clock), re-rendering every second until it
 * passes. 0 once it has, or when there is nothing to wait for.
 */
export function useCountdown(endsAt: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (endsAt === null) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      setNow(Date.now());
      if (Date.now() < endsAt) timer = setTimeout(tick, TICK_MS);
    };
    timer = setTimeout(tick, 0);
    return () => clearTimeout(timer);
  }, [endsAt]);
  return endsAt === null ? 0 : Math.max(0, endsAt - now);
}
