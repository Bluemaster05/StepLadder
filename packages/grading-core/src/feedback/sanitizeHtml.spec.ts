import { describe, it, expect } from 'vitest';
import { isRichTextDoc, sanitizeFeedbackHtml } from './sanitizeHtml';

describe('sanitizeFeedbackHtml', () => {
  it('removes scripts and event handlers', () => {
    expect(
      sanitizeFeedbackHtml(
        '<b>ok</b><script>1</script><img src="x" onerror="1">',
      ),
    ).toBe('<b>ok</b><img src="x">');
  });

  it('keeps styles, since most views show feedback in an iframe', () => {
    expect(
      sanitizeFeedbackHtml(
        '<style>.pass{color:green}</style><p class="pass">ok</p>',
      ),
    ).toBe('<style>.pass{color:green}</style><p class="pass">ok</p>');
  });

  it('returns plain text unchanged', () => {
    expect(sanitizeFeedbackHtml('a < b & c')).toBe('a < b & c');
  });

  it.each([
    'Expected List<Integer>, got null',
    'File "main.py", line 3, in <module>',
    'Map<String, Integer> is empty',
    'ends with x<y',
  ])('keeps text that only looks like tags: %s', (text) => {
    expect(sanitizeFeedbackHtml(text)).toBe(text);
  });

  it('cleans look-alike tags that carry event handlers', () => {
    expect(sanitizeFeedbackHtml('<foo onclick="steal()">hi</foo>')).toBe('hi');
  });

  it('cleans plain text mixed with real tags', () => {
    expect(sanitizeFeedbackHtml('List<Integer> <b>bold</b>')).toBe(
      'List <b>bold</b>',
    );
  });

  it('cleans markup that hides a payload in noscript', () => {
    expect(
      sanitizeFeedbackHtml(
        '<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>',
      ),
    ).not.toContain('onerror');
  });

  it('keeps working after moving to a fresh window', () => {
    for (let i = 0; i < 600; i++) sanitizeFeedbackHtml('<b>x</b>');
    expect(sanitizeFeedbackHtml('<b>ok</b><script>1</script>')).toBe(
      '<b>ok</b>',
    );
  });

  it('returns TipTap JSON unchanged', () => {
    const doc = JSON.stringify({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: '<script>' }] },
      ],
    });
    expect(sanitizeFeedbackHtml(doc)).toBe(doc);
  });
});

describe('isRichTextDoc', () => {
  it('accepts a TipTap document', () => {
    expect(isRichTextDoc('{"type":"doc","content":[]}')).toBe(true);
  });

  it('rejects other JSON, broken JSON and HTML', () => {
    expect(isRichTextDoc('{"type":"paragraph"}')).toBe(false);
    expect(isRichTextDoc('{"type":')).toBe(false);
    expect(isRichTextDoc('<p>hi</p>')).toBe(false);
    expect(isRichTextDoc('null')).toBe(false);
  });
});
