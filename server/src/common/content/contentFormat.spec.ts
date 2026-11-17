import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  ContentFormatEnum,
  normalizeContent,
  updateContent,
} from './contentFormat';

const DOC = '{"type":"doc","content":[{"type":"paragraph"}]}';

describe('normalizeContent', () => {
  it('treats empty and blank text as no content', () => {
    for (const format of Object.values(ContentFormatEnum)) {
      expect(normalizeContent(format, '', 'notes')).toBeNull();
      expect(normalizeContent(format, '   ', 'notes')).toBeNull();
      expect(normalizeContent(format, null, 'notes')).toBeNull();
    }
  });

  it('removes scripts from HTML', () => {
    const clean = normalizeContent(
      ContentFormatEnum.HTML,
      '<p>Check the loop</p><script>alert(1)</script>',
      'notes',
    );
    expect(clean).toContain('<p>Check the loop</p>');
    expect(clean).not.toContain('script');
  });

  it('keeps plain text as written, markup and all', () => {
    expect(
      normalizeContent(
        ContentFormatEnum.PLAIN_TEXT,
        'Expected List<Integer> & a <b>',
        'notes',
      ),
    ).toBe('Expected List<Integer> & a <b>');
  });

  it('requires a TipTap doc for rich text', () => {
    expect(normalizeContent(ContentFormatEnum.RICH_TEXT, DOC, 'notes')).toBe(
      DOC,
    );
    expect(() =>
      normalizeContent(ContentFormatEnum.RICH_TEXT, 'just words', 'notes'),
    ).toThrow(BadRequestException);
  });
});

describe('updateContent', () => {
  const current = { format: ContentFormatEnum.RICH_TEXT, content: DOC };

  it('keeps the current content when nothing is sent', () => {
    expect(updateContent(current, {}, 'notes')).toEqual(current);
  });

  it('checks new text against the format sent with it', () => {
    expect(
      updateContent(
        current,
        { format: ContentFormatEnum.PLAIN_TEXT, content: 'Look at tests' },
        'notes',
      ),
    ).toEqual({
      format: ContentFormatEnum.PLAIN_TEXT,
      content: 'Look at tests',
    });
  });

  it('checks new text against the current format when none is sent', () => {
    expect(() =>
      updateContent(current, { content: 'not a doc' }, 'notes'),
    ).toThrow(BadRequestException);
  });

  it('clears the text when only the format changes', () => {
    expect(
      updateContent(current, { format: ContentFormatEnum.HTML }, 'notes'),
    ).toEqual({ format: ContentFormatEnum.HTML, content: null });
  });

  it('keeps the text when the same format is sent again', () => {
    expect(
      updateContent(current, { format: ContentFormatEnum.RICH_TEXT }, 'notes'),
    ).toEqual(current);
  });
});
