import { BadRequestException } from '@nestjs/common';
import { isRichTextDoc, sanitizeStepHtml } from '../functions/sanitizeHtml';
import { humanizeFieldName } from '../validation/validationExceptionFactory';

/** How a block of teacher-written text is stored and shown. */
export enum ContentFormatEnum {
  /** A serialized TipTap document. */
  RICH_TEXT = 'RICH_TEXT',
  /** An HTML page or fragment, sanitized on save. */
  HTML = 'HTML',
  PLAIN_TEXT = 'PLAIN_TEXT',
}

export interface StoredContent {
  format: ContentFormatEnum;
  content: string | null;
}

/**
 * Checks and cleans text written in `format`: HTML is sanitized, rich text must be a
 * TipTap doc, plain text is kept as written. Empty means no content.
 */
export function normalizeContent(
  format: ContentFormatEnum,
  content: string | null | undefined,
  field: string,
): string | null {
  if (!content || !content.trim()) return null;
  switch (format) {
    case ContentFormatEnum.HTML:
      return sanitizeStepHtml(content);
    case ContentFormatEnum.RICH_TEXT:
      if (!isRichTextDoc(content)) {
        throw new BadRequestException(
          `${humanizeFieldName(field)} must be a valid rich text document.`,
        );
      }
      return content;
    case ContentFormatEnum.PLAIN_TEXT:
      return content;
  }
}

/**
 * The content after an update. Sending the text re-checks it in the (new or current)
 * format; changing only the format clears text that was written for the old one.
 */
export function updateContent(
  current: StoredContent,
  sent: { format?: ContentFormatEnum; content?: string | null },
  field: string,
): StoredContent {
  const format = sent.format ?? current.format;
  if (sent.content !== undefined) {
    return { format, content: normalizeContent(format, sent.content, field) };
  }
  return {
    format,
    content: format === current.format ? current.content : null,
  };
}
