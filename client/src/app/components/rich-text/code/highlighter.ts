import type { BundledLanguage, Highlighter } from 'shiki';

/**
 * Syntax colors for code in the editor and viewer. Shiki and each language load on first use;
 * until then tokensFor() returns null and the code shows uncolored. Subscribers hear when more
 * becomes available.
 */

export interface CodeToken {
  content: string;
  /** A light-dark() pair, which follows the page's color-scheme */
  color?: string;
}

const THEMES = { light: 'github-light', dark: 'github-dark' } as const;

/** The dark theme's comments are too faint to read on --code-bg */
const COLOR_FIXES = { [THEMES.dark]: { '#6a737d': '#8b949e' } };

/** Code is colored again on every keystroke, so very long code stays plain. */
const MAX_COLORED_LENGTH = 50_000;
const MAX_CACHED = 200;

let highlighter: Highlighter | undefined;
let languages: Record<string, unknown> = {};
let started = false;
const requestedLanguages = new Set<string>();
const cache = new Map<string, CodeToken[][]>();
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function start() {
  if (started) return;
  started = true;
  try {
    const { bundledLanguages, createHighlighter, createJavaScriptRegexEngine } =
      await import('shiki');
    highlighter = await createHighlighter({
      themes: [THEMES.light, THEMES.dark],
      langs: [],
      // Avoids shipping Shiki's WebAssembly engine
      engine: createJavaScriptRegexEngine({ forgiving: true }),
    });
    languages = bundledLanguages;
    notify();
  } catch {
    // Code stays readable without colors; the next code shown tries again
    started = false;
  }
}

async function loadLanguage(shiki: Highlighter, language: BundledLanguage) {
  if (requestedLanguages.has(language)) return;
  requestedLanguages.add(language);
  try {
    await shiki.loadLanguage(language);
    notify();
  } catch {
    requestedLanguages.delete(language);
  }
}

function isBundledLanguage(language: string): language is BundledLanguage {
  return Object.hasOwn(languages, language);
}

/**
 * Colored tokens per line, or null to show the code plain: while loading, with no or an unknown
 * language, or when it is very long. The same code gives the same array, so it can be used as a
 * store snapshot.
 */
export function tokensFor(code: string, language: string): CodeToken[][] | null {
  const lang = language.trim().toLowerCase();
  if (!lang || lang === 'text' || code.length > MAX_COLORED_LENGTH) return null;
  if (!highlighter) {
    void start();
    return null;
  }
  if (!isBundledLanguage(lang)) return null;
  if (!highlighter.getLoadedLanguages().includes(lang)) {
    void loadLanguage(highlighter, lang);
    return null;
  }

  const key = `${lang}\u0000${code}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const { tokens } = highlighter.codeToTokens(code, {
    lang,
    themes: THEMES,
    defaultColor: 'light-dark()',
    colorReplacements: COLOR_FIXES,
  });
  const result = tokens.map((line) =>
    line.map((token) => ({ content: token.content, color: token.htmlStyle?.color }))
  );
  if (cache.size >= MAX_CACHED) cache.clear();
  cache.set(key, result);
  return result;
}
