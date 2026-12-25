/** How code is colored everywhere: in rich text, the zip browser and the playground. */
export const THEMES = { light: 'github-light', dark: 'github-dark' } as const;

/** GitHub's newer shades, where the themes' own are too faint to read on --code-bg (WCAG AA). */
export const COLOR_FIXES = {
  [THEMES.light]: { '#e36209': '#953800' },
  [THEMES.dark]: { '#6a737d': '#8b949e' },
};
