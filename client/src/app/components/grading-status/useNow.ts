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
    const id = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(id);
  }, [ticking]);
  return now;
}
