'use client';

import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
}

function readColors(): string {
  const styles = getComputedStyle(document.documentElement);
  return ['--inset', '--text', '--accent'].map((name) => styles.getPropertyValue(name).trim()).join('|');
}

/** A sandboxed frame can't see the app's CSS, so its colors are written into the frame's content. */
export function useFrameThemeStyle(): string {
  const colors = useSyncExternalStore(subscribe, readColors, () => '');
  if (!colors) return '';
  const [background, text, link] = colors.split('|');
  return `<style>html,body{background:${background};color:${text};font-family:sans-serif}a{color:${link}}</style>`;
}
