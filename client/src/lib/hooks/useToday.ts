"use client";

import { useSyncExternalStore } from "react";

/** Checks again just after midnight, and when the tab comes back (a sleeping laptop skips timers). */
function subscribeToDayChanges(onChange: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const scheduleAtMidnight = () => {
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    timer = setTimeout(() => {
      onChange();
      scheduleAtMidnight();
    }, nextMidnight.getTime() - now.getTime() + 1000);
  };
  const onVisible = () => {
    if (document.visibilityState === "visible") onChange();
  };

  scheduleAtMidnight();
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

const getTodayKey = () => new Date().toDateString();
const getServerTodayKey = () => null;

/** Today's date in the browser, or null during the server render so hydration agrees. Rolls over at midnight. */
export function useToday(): Date | null {
  const todayKey = useSyncExternalStore(subscribeToDayChanges, getTodayKey, getServerTodayKey);
  return todayKey ? new Date(todayKey) : null;
}
