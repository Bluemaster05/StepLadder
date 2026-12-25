import { describe, expect, it } from 'vitest';
import { codeLanguage } from './codeLanguage';
import { recolor } from './recolor';
import type { CodeLine } from './types';

describe('codeLanguage', () => {
  it.each([
    ['src/index.js', 'js'],
    ['src/Main.JAVA', 'java'],
    ['lib/list.h', 'c'],
    ['Dockerfile', 'docker'],
    ['a.b/Makefile', 'make'],
    ['constructor', 'constructor'],
  ])('%s is %s', (path, language) => {
    expect(codeLanguage(path)).toBe(language);
  });
});

describe('recolor', () => {
  const colored: CodeLine[] = [
    [{ content: 'let', color: 'red' }, { content: ' a' }],
    [{ content: 'if', color: 'red' }, { content: ' (a)' }],
    [{ content: 'end', color: 'blue' }],
  ];
  const text = (lines: CodeLine[]) => lines.map((line) => line.map((t) => t.content).join('')).join('\n');

  it.each([
    'let a\nif (a)\nend',
    'let a\nif (ab)\nend',
    'let a\n\nif (a)\nend',
    'let a\nend',
    'end\nend\nend\nend',
    '',
    'x',
  ])('always shows the text as it is now: %j', (code) => {
    expect(text(recolor(code, colored))).toBe(code);
  });

  it('keeps the colors of lines that moved and of the start of the changed one', () => {
    const lines = recolor('let a\nnew\nif (a)\nend', colored);
    expect(lines[0]).toBe(colored[0]);
    expect(lines[2]).toBe(colored[1]);
    expect(lines[3]).toBe(colored[2]);
    expect(recolor('let abc\nif (a)\nend', colored)[0]).toEqual([
      { content: 'let', color: 'red' },
      { content: ' a' },
      { content: 'bc' },
    ]);
  });
});
