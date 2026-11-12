import { describe, it, expect } from 'vitest';
import { sanitizeFeedbackHtml, sanitizeStepHtml } from './sanitizeHtml';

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

  it('keeps working after the shared purifier moves to a fresh window', () => {
    // Feedback and step pages share one purifier; this many uses replaces its window
    for (let i = 0; i < 600; i++) sanitizeFeedbackHtml('<b>x</b>');
    expect(
      sanitizeStepHtml(
        '<html><head><link rel="preload" href="x.js"></head><body></body></html>',
      ),
    ).toBe('<html><head><link rel="preload"></head><body></body></html>');
  });
});
