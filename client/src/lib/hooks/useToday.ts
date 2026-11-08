"use client";

import { useSyncExternalStore } from "react";

const subscribeToNothing = () => () => {};
const getTodayKey = () => new Date().toDateString();
const getServerTodayKey = () => null;

/** Today's date in the browser, or null during the server render so hydration agrees. */
export function useToday(): Date | null {
  const todayKey = useSyncExternalStore(subscribeToNothing, getTodayKey, getServerTodayKey);
  return todayKey ? new Date(todayKey) : null;
}
