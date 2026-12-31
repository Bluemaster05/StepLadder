'use client';

import { useCallback, useSyncExternalStore } from 'react';

const STORAGE_KEY = 'analytics-hide-ferpa';
const CHANGE_EVENT = 'analytics-hide-ferpa-change';

/** Used when storage is unavailable, so the choice still holds until the tab is closed */
let unsaved = false;

function read(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true' || unsaved;
  } catch {
    return unsaved;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

/**
 * Whether the analytics pages hide what is about a single student. Remembered in the browser and
 * shared by every analytics page, so moving between them or reloading never shows it by accident.
 */
export function useHideFerpa() {
  const isFerpaHidden = useSyncExternalStore(subscribe, read, () => false);

  const onToggleFerpa = useCallback(() => {
    const next = !read();
    unsaved = false;
    try {
      localStorage.setItem(STORAGE_KEY, String(next));
    } catch {
      unsaved = next;
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);

  return { isFerpaHidden, onToggleFerpa };
}
