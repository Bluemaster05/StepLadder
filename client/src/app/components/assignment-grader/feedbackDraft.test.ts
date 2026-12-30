import { describe, expect, it } from 'vitest';
import type { SubmissionResponseDto } from '@/lib/api/submissions.api';
import { feedbackDraftOf } from './types';

const draftOf = (feedbackHtml: string) => feedbackDraftOf({ feedbackHtml } as SubmissionResponseDto);

describe('feedbackDraftOf', () => {
  it('turns simple paragraphs into plain text and leaves the rest alone', () => {
    expect(draftOf('<p>One</p>')).toBe('One');
    expect(draftOf('\n <p>One</p>\n  <p>two</p> ')).toBe('One\n\ntwo');
    expect(draftOf('<p>One</p><ul><li>two</li></ul>')).toBe('<p>One</p><ul><li>two</li></ul>');
  });

  // Each paragraph used to make this four times slower: 14 froze the tab
  it('is quick for many paragraphs followed by something else', () => {
    const feedback = '<p>a</p>\n  '.repeat(2000) + '<b>x</b>';
    const started = performance.now();
    expect(draftOf(feedback)).toBe(feedback);
    expect(performance.now() - started).toBeLessThan(500);
  });
});
