import { describe, expect, it } from 'vitest';
import { toCsv } from './toCsv';

describe('toCsv', () => {
  it('writes one line per row, with nothing for null', () => {
    expect(
      toCsv([
        ['Name', 'Grade'],
        ['Zoë', 0],
        ['Sam', null],
      ]),
    ).toBe('\uFEFFName,Grade\r\nZoë,0\r\nSam,\r\n');
  });

  it('quotes commas, quotes and line breaks', () => {
    expect(toCsv([['a,b', 'say "hi"', 'two\nlines']])).toBe(
      '\uFEFF"a,b","say ""hi""","two\nlines"\r\n',
    );
  });

  it.each(['=1+1', '+1', '-1', '@SUM(A1)', '\t=1'])(
    'keeps %j from running as a formula',
    (text) => {
      expect(toCsv([[text]])).toBe(`\uFEFF'${text}\r\n`);
    },
  );

  it('leaves negative numbers as numbers', () => {
    expect(toCsv([[-2]])).toBe('\uFEFF-2\r\n');
  });
});
