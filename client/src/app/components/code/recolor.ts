import type { CodeLine } from './types';

const textOf = (line: CodeLine) => line.map((token) => token.content).join('');

/** The line's own colors up to where its text changed, and none after. */
function recolorLine(text: string, old: CodeLine | undefined): CodeLine {
  const line: CodeLine = [];
  let at = 0;
  for (const token of old ?? []) {
    if (!text.startsWith(token.content, at)) break;
    line.push(token);
    at += token.content.length;
  }
  if (at < text.length) line.push({ content: text.slice(at) });
  return line;
}

/**
 * The code as it is now, with the colors of an earlier version wherever it still matches. Shown
 * while the new colors are worked out, so typing never waits for them.
 */
export function recolor(code: string, colored: CodeLine[]): CodeLine[] {
  const now = code.split('\n');
  const old = colored.map(textOf);
  const shorter = Math.min(now.length, old.length);
  let top = 0;
  while (top < shorter && now[top] === old[top]) top++;
  let bottom = 0;
  while (bottom < shorter - top && now[now.length - 1 - bottom] === old[old.length - 1 - bottom]) bottom++;
  return now.map((text, i) => {
    if (i < top) return colored[i];
    const fromEnd = now.length - i;
    if (fromEnd <= bottom) return colored[colored.length - fromEnd];
    return recolorLine(text, colored[i]);
  });
}
