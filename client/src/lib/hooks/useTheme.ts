'use client';

import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
}

const getTheme = () =>
  document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';

/** The theme on screen, or null during the server render. */
export function useTheme(): 'light' | 'dark' | null {
  return useSyncExternalStore(subscribe, getTheme, () => null);
}
