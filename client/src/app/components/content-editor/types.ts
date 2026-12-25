import type { JSONContent } from '@/app/components/rich-text';
import {
  carouselImagesOf,
  codeTabsOf,
  isVideoSrc,
  stringAttr,
} from '@/app/components/rich-text/nodeAttrs';

/** How a block of teacher-written text is stored (matches the server's ContentFormatEnum). */
export type ContentFormat = 'RICH_TEXT' | 'HTML' | 'PLAIN_TEXT';

export const CONTENT_FORMAT_LABELS: Record<ContentFormat, string> = {
  RICH_TEXT: 'Rich text',
  PLAIN_TEXT: 'Plain text',
  HTML: 'Full-page HTML',
};

/**
 * Text being edited, kept per format so switching formats back and forth doesn't lose
 * what was written. Only the chosen format's value is saved.
 */
export interface ContentDraft {
  format: ContentFormat;
  richText: JSONContent | null;
  html: string;
  plain: string;
  /** Name of the .html file the HTML came from, while it's unchanged. */
  htmlFileName: string | null;
}

export function emptyContentDraft(format: ContentFormat = 'RICH_TEXT'): ContentDraft {
  return { format, richText: null, html: '', plain: '', htmlFileName: null };
}

function parseRichText(content: string): JSONContent | null {
  const trimmed = content.trim();
  if (!trimmed.startsWith('{')) return null;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return typeof parsed === 'object' && parsed !== null && 'type' in parsed && parsed.type === 'doc'
      ? (parsed as JSONContent)
      : null;
  } catch {
    return null;
  }
}

/** A draft holding saved content. */
export function contentDraftFrom(
  format: ContentFormat | null | undefined,
  content: string | null | undefined
): ContentDraft {
  const draft = emptyContentDraft(format ?? 'RICH_TEXT');
  if (!content) return draft;
  switch (draft.format) {
    case 'RICH_TEXT':
      return { ...draft, richText: parseRichText(content) };
    case 'HTML':
      return { ...draft, html: content };
    case 'PLAIN_TEXT':
      return { ...draft, plain: content };
  }
}

/** Whether a TipTap doc has anything a reader would see. */
export function isRichTextEmpty(doc: JSONContent | null): boolean {
  if (!doc) return true;
  // Keep in step with hasRichTextContent in the server's submissionFiles.ts
  const hasContent = (node: JSONContent): boolean => {
    // These blocks keep their content in attributes, and start out empty
    if (node.type === 'codeTabs') return codeTabsOf(node.attrs ?? {}).some((tab) => tab.code.trim());
    if (node.type === 'imageCarousel') return carouselImagesOf(node.attrs ?? {}).length > 0;
    if (node.type === 'video') return isVideoSrc(stringAttr(node.attrs ?? {}, 'src').trim());
    return (
    (node.type === 'text' && Boolean(node.text?.trim())) ||
    // Images, code blocks, rules and the like count even without text
    (node.type !== undefined &&
      !['doc', 'paragraph', 'text', 'hardBreak', 'heading', 'bulletList', 'orderedList', 'listItem', 'blockquote'].includes(
        node.type
      )) ||
    (node.content ?? []).some(hasContent)
    );
  };
  return !hasContent(doc);
}

export function isContentDraftEmpty(draft: ContentDraft): boolean {
  switch (draft.format) {
    case 'RICH_TEXT':
      return isRichTextEmpty(draft.richText);
    case 'HTML':
      return !draft.html.trim();
    case 'PLAIN_TEXT':
      return !draft.plain.trim();
  }
}

/** The chosen format's text as the API takes it: '' when empty, which clears it. */
export function contentDraftValue(draft: ContentDraft): string {
  if (isContentDraftEmpty(draft)) return '';
  switch (draft.format) {
    case 'RICH_TEXT':
      return JSON.stringify(draft.richText);
    case 'HTML':
      return draft.html;
    case 'PLAIN_TEXT':
      return draft.plain;
  }
}
