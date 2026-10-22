import DOMPurify from 'isomorphic-dompurify';

const DOCTYPE_PATTERN = /^\s*<!doctype html[^>]*>/i;
const DOCUMENT_PATTERN = /<(?:!doctype|html|head|body)[\s>]/i;
const TAG_PATTERN = /<[a-z!/?]/i;

// A <link> may only load a stylesheet; preload, prefetch and the rest lose their href.
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (
    node.nodeName === 'LINK' &&
    node.getAttribute('rel')?.trim().toLowerCase() !== 'stylesheet'
  ) {
    node.removeAttribute('href');
  }
});

/**
 * Cleans a teacher's HTML step page. Styles, stylesheets and markup stay;
 * scripts, event handlers, javascript: URLs, frames and forms are removed.
 * A full document keeps its <html>, <head> and doctype, a fragment stays a fragment.
 */
export function sanitizeStepHtml(html: string): string {
  const wholeDocument = DOCUMENT_PATTERN.test(html);
  const clean = DOMPurify.sanitize(html, {
    WHOLE_DOCUMENT: wholeDocument,
    // Keeps a leading <style> in a fragment, which the parser would otherwise drop
    FORCE_BODY: !wholeDocument,
    ADD_TAGS: ['link'],
    ADD_ATTR: ['rel'],
    FORBID_TAGS: ['form', 'iframe', 'frame', 'object', 'embed', 'base', 'meta'],
  });
  return wholeDocument && DOCTYPE_PATTERN.test(html)
    ? `<!DOCTYPE html>\n${clean}`
    : clean;
}

/**
 * Cleans grading feedback, which may be HTML, plain text or a TipTap JSON doc.
 * Only HTML is touched: plain text and TipTap JSON are returned unchanged so
 * they aren't escaped. The page renders feedback inline, so <style> is not allowed.
 */
export function sanitizeFeedbackHtml(feedback: string): string {
  if (isRichTextDoc(feedback) || !TAG_PATTERN.test(feedback)) return feedback;
  return DOMPurify.sanitize(feedback, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['style', 'link', 'form'],
  });
}

/** Whether a string is a serialized TipTap document. */
export function isRichTextDoc(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed.startsWith('{')) return false;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return (
      typeof parsed === 'object' &&
      parsed !== null &&
      'type' in parsed &&
      parsed.type === 'doc'
    );
  } catch {
    return false;
  }
}
