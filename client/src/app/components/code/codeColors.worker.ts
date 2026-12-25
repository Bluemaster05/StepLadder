import { bundledLanguages, createHighlighter, createJavaScriptRegexEngine, type BundledLanguage } from 'shiki';
import { codeLanguage } from './codeLanguage';
import type { CodeLine, ColorReply, ColorRequest } from './types';

/**
 * Works out syntax colors away from the page, so a file that is slow to read (by accident or
 * on purpose) can't freeze it. See codeColors.ts, which stops this worker when it takes too long.
 */
const THEMES = { light: 'github-light', dark: 'github-dark' } as const;

/** GitHub's newer shades, where the themes' own are too faint on our backgrounds (WCAG AA). */
const COLOR_REPLACEMENTS = {
  [THEMES.light]: { '#e36209': '#953800' },
  [THEMES.dark]: { '#6a737d': '#8b949e' },
};

const highlighter = createHighlighter({
  themes: [THEMES.light, THEMES.dark],
  langs: [],
  // Instead of Shiki's WebAssembly engine, which is a bigger download
  engine: createJavaScriptRegexEngine({ forgiving: true }),
});

function isBundled(language: string): language is BundledLanguage {
  return Object.hasOwn(bundledLanguages, language);
}

async function colorsFor({ code, path }: ColorRequest): Promise<CodeLine[] | null> {
  const lang = codeLanguage(path);
  if (!isBundled(lang)) return null;
  const shiki = await highlighter;
  await shiki.loadLanguage(lang);
  const { tokens } = shiki.codeToTokens(code, {
    lang,
    themes: THEMES,
    defaultColor: 'light-dark()',
    colorReplacements: COLOR_REPLACEMENTS,
    tokenizeMaxLineLength: 2000,
  });
  return tokens.map((line) => line.map(({ content, htmlStyle }) => ({ content, color: htmlStyle?.color })));
}

self.addEventListener('message', (event: MessageEvent<ColorRequest>) => {
  const { id } = event.data;
  const reply = (lines: CodeLine[] | null) => self.postMessage({ id, lines } satisfies ColorReply);
  colorsFor(event.data).then(reply, () => reply(null));
});
