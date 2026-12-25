import { describe, expect, it } from 'vitest';
import { isTooComplexHtml } from './htmlCost';

describe('isTooComplexHtml', () => {
  it.each([
    ['nothing', ''],
    ['a normal page', '<h1>Hi</h1><p class="a">x <b>y</b></p>'.repeat(500)],
    ['many unclosed paragraphs', '<p>x'.repeat(20_000)],
    ['some nesting', '<div>'.repeat(100) + 'x' + '</div>'.repeat(100)],
    ['a long svg path', `<svg><path d="${'M 1 2 '.repeat(50_000)}"/></svg>`],
    ['text full of <', '<'.repeat(500_000)],
  ])('allows %s', (_name, html) => {
    expect(isTooComplexHtml(html)).toBe(false);
  });

  it.each([
    ['deep nesting', '<b>'.repeat(5_000)],
    ['too many elements', '<i>a</i>'.repeat(300_000)],
    ['many deep elements', '<b>'.repeat(400) + '<i></i>'.repeat(50_000)],
    [
      'too many attributes',
      `<p ${Array.from({ length: 2_000 }, (_, i) => `a${i}=1`).join(' ')}>`,
    ],
  ])('refuses %s', (_name, html) => {
    expect(isTooComplexHtml(html)).toBe(true);
  });
});
