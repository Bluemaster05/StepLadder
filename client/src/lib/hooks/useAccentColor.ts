"use client";

import { useSyncExternalStore } from "react";
import { ACCENT_STORAGE_KEY, DEFAULT_ACCENT, isAccentColor, type AccentColor } from "@/lib/accentColors";

function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-accent"] });
  return () => observer.disconnect();
}

function getAccent(): AccentColor {
  const value = document.documentElement.getAttribute("data-accent");
  return isAccentColor(value) ? value : DEFAULT_ACCENT;
}

function setAccent(color: AccentColor) {
  document.documentElement.setAttribute("data-accent", color);
  try {
    localStorage.setItem(ACCENT_STORAGE_KEY, color);
  } catch {
    // Storage is blocked: the color lasts until the page reloads
  }
}

/** The app color on screen, and a way to change it. */
export function useAccentColor() {
  const accent = useSyncExternalStore(subscribe, getAccent, () => DEFAULT_ACCENT);
  return { accent, setAccent };
}
