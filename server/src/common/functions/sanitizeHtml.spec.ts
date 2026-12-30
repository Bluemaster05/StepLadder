import { describe, it, expect } from 'vitest';
import {
  isRichTextDoc,
  sanitizeFeedbackHtml,
  sanitizeStepHtml,
} from './sanitizeHtml';

describe('sanitizeFeedbackHtml with elements that take their contents along', () => {
  it.each(['desc', 'mi', 'mtext', 'annotation-xml', 'foreignobject'])(
    'cleans what is inside <%s>',
    (tag) => {
      expect(
        sanitizeFeedbackHtml(`x<${tag}><img src=x onerror=alert(1)></${tag}>`),
      ).not.toContain('onerror');
    },
  );
});

describe('sanitizeStepHtml', () => {
  it('leaves plain markup alone', () => {
    expect(
      sanitizeStepHtml('<h2>Task</h2><p>Write <code>main</code>.</p>'),
    ).toBe('<h2>Task</h2><p>Write <code>main</code>.</p>');
  });

  it('removes scripts, event handlers and javascript: links', () => {
    expect(
      sanitizeStepHtml(
        '<p onclick="x()">a</p><script>alert(1)</script><a href="javascript:alert(1)">l</a><img src="i.png" onerror="x()">',
      ),
    ).toBe('<p>a</p><a>l</a><img src="i.png">');
  });

  it('removes frames, embeds and forms', () => {
    expect(
      sanitizeStepHtml(
        '<iframe src="x"></iframe><object data="x"></object><embed src="x"><form><input></form><p>ok</p>',
      ),
    ).toBe('<input><p>ok</p>');
  });

  it('keeps a leading <style> in a fragment', () => {
    expect(sanitizeStepHtml('<style>p{color:red}</style><p>a</p>')).toBe(
      '<style>p{color:red}</style><p>a</p>',
    );
  });

  it('keeps a full document with its doctype, head and stylesheets', () => {
    const clean = sanitizeStepHtml(
      '<!DOCTYPE html><html><head><title>T</title><link rel="stylesheet" href="https://cdn/x.css"><style>body{}</style><script>1</script></head><body><p>a</p></body></html>',
    );
    expect(clean).toBe(
      '<!DOCTYPE html>\n<html><head><title>T</title><link rel="stylesheet" href="https://cdn/x.css"><style>body{}</style></head><body><p>a</p></body></html>',
    );
  });

  it('drops the href from links that are not stylesheets', () => {
    expect(
      sanitizeStepHtml(
        '<html><head><link rel="preload" href="x.js"></head><body></body></html>',
      ),
    ).toBe('<html><head><link rel="preload"></head><body></body></html>');
  });

  it('removes meta refresh redirects', () => {
    expect(
      sanitizeStepHtml(
        '<html><head><meta http-equiv="refresh" content="0;url=https://evil"></head><body></body></html>',
      ),
    ).toBe('<html><head></head><body></body></html>');
  });
});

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
    expect(
      sanitizeStepHtml(
        '<html><head><link rel="preload" href="x.js"></head><body></body></html>',
      ),
    ).toBe('<html><head><link rel="preload"></head><body></body></html>');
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

describe('HTML too complex to clean', () => {
  const nested = '<b>'.repeat(20_000) + 'done <img src=x onerror=alert(1)>';

  it('is refused for a step page', () => {
    expect(() => sanitizeStepHtml(nested)).toThrow('too complex');
  });

  it('is kept as plain text for feedback', () => {
    expect(sanitizeFeedbackHtml(nested)).toBe('done');
    // Nothing left over may read as a tag
    expect(sanitizeFeedbackHtml(`${nested}<<img src=x onerror=x`)).not.toMatch(
      /<[a-z]/i,
    );
  });
});
