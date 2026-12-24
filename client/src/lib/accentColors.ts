/** App colors the user can pick. Each one's palette is under [data-accent] in globals.css. */
export const ACCENT_COLORS = [
  { id: "purple", label: "Purple" },
  { id: "blue", label: "Blue" },
  { id: "green", label: "Green" },
  { id: "orange", label: "Orange" },
  { id: "pink", label: "Pink" },
] as const;

export type AccentColor = (typeof ACCENT_COLORS)[number]["id"];

export const DEFAULT_ACCENT: AccentColor = "purple";

/** Kept in this browser, like light and dark mode. ThemeScript applies it before first paint. */
export const ACCENT_STORAGE_KEY = "accent-color";

export function isAccentColor(value: string | null): value is AccentColor {
  return ACCENT_COLORS.some((color) => color.id === value);
}
