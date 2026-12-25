import { describe, expect, it } from 'vitest';
import { codeRows, type CodeRow } from './types';

const text = (count: number) => Array.from({ length: count }, (_, i) => `line ${i + 1}`).join('\n');
const range = (start: number, end: number, isCommon = false) => ({ start, end, block: 0, isCommon });
const shape = (rows: CodeRow[]) =>
  rows.filter((row) => row.kind === 'gap').map((row) => (row.kind === 'gap' ? [row.start, row.end] : []));

describe('codeRows', () => {
  it('folds long stretches without a match, and keeps a few lines around one', () => {
    const rows = codeRows({ path: 'a.js', text: text(100), ranges: [range(40, 50)] }, new Set());
    expect(shape(rows)).toEqual([
      [1, 35],
      [55, 100],
    ]);
    // 36-39 lead in, the match, and 51-54 after it
    expect(rows.filter((row) => row.kind === 'line')).toHaveLength(4 + 11 + 4);
  });

  it('folds starter code like lines without a match, and shows it once opened', () => {
    const side = { path: 'a.js', text: text(60), ranges: [range(1, 40, true), range(41, 60)] };
    expect(shape(codeRows(side, new Set()))).toEqual([[1, 36]]);
    const opened = codeRows(side, new Set([1]));
    expect(opened).toHaveLength(60);
    expect(opened[0]).toMatchObject({ number: 1, isCommon: true, text: 'line 1' });
  });

  it('shows short files and short gaps in full, without carriage returns', () => {
    const rows = codeRows({ path: 'a.js', text: 'a\r\nb\r\nc', ranges: [range(2, 2)] }, new Set());
    expect(rows.map((row) => row.kind === 'line' && row.text)).toEqual(['a', 'b', 'c']);
    expect(rows.map((row) => row.kind === 'line' && row.block)).toEqual([null, 0, null]);
  });
});
