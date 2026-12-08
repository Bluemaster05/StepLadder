"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

const STORAGE_KEY = "sidebar-collapsed-sections";
const CHANGE_EVENT = "sidebar-collapsed-sections-change";

/** Sections that start collapsed until the person opens them */
const DEFAULT_COLLAPSED = ["manage"];

function readRaw(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

function parse(raw: string | null): string[] {
  if (raw === null) return DEFAULT_COLLAPSED;
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : DEFAULT_COLLAPSED;
  } catch {
    return DEFAULT_COLLAPSED;
  }
}

/** Which sidebar sections are collapsed, remembered across visits */
export function useCollapsedNavSections() {
  const raw = useSyncExternalStore(subscribe, readRaw, () => null);
  const collapsed = useMemo(() => new Set(parse(raw)), [raw]);

  const toggle = useCallback((id: string) => {
    const next = new Set(parse(readRaw()));
    if (next.has(id)) next.delete(id);
    else next.add(id);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...next]));
    } catch {
      // Storage unavailable: the toggle just won't stick
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);

  return { collapsed, toggle };
}
