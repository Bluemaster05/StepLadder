import { describe, expect, it } from 'vitest';
import { feedbackToPlainText, sanitizeInlineFeedback } from './sanitizeFeedback';

describe('sanitizeInlineFeedback', () => {
  it('removes scripts, handlers and styles but keeps the feedback', () => {
    const clean = sanitizeInlineFeedback(
      '<style>body{display:none}</style><p onclick="steal()">Good</p><script>steal()</script>'
    );
    expect(clean).toBe('<p>Good</p>');
  });

  it('does not take an element that hides its contents for text', () => {
    expect(sanitizeInlineFeedback('x<desc><img src=x onerror=alert(1)></desc>')).not.toBeNull();
  });

  it('leaves text that only looks like markup to be shown as text', () => {
    expect(sanitizeInlineFeedback('Expected List<Integer>')).toBeNull();
    expect(feedbackToPlainText('Expected List<Integer>')).toBe('Expected List<Integer>');
  });

  it('does not treat an unknown tag with a handler as text', () => {
    expect(sanitizeInlineFeedback('<foo onclick="steal()">hi</foo>')).toBe('hi');
  });

  it('gives a one-line preview', () => {
    expect(feedbackToPlainText('<p>One</p>\n<p>two</p>')).toBe('One two');
    expect(feedbackToPlainText('<ul><li>One</li><li>two</li></ul>three<br>four')).toBe('One two three four');
  });
});
