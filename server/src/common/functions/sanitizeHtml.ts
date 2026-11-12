import {
  getHtmlPurifier,
  isRichTextDoc,
  sanitizeFeedbackHtml,
} from '@stepladder/grading-core';

const DOCTYPE_PATTERN = /^\s*<!doctype html[^>]*>/i;
const DOCUMENT_PATTERN = /<(?:!doctype|html|head|body)[\s>]/i;

// Feedback cleaning lives in the grading core, which the desktop grader app shares
export { isRichTextDoc, sanitizeFeedbackHtml };

/**
 * Cleans a teacher's HTML step page. Styles, stylesheets and markup stay;
 * scripts, event handlers, javascript: URLs, frames and forms are removed.
 * A full document keeps its <html>, <head> and doctype, a fragment stays a fragment.
 */
export function sanitizeStepHtml(html: string): string {
  const wholeDocument = DOCUMENT_PATTERN.test(html);
  const clean = getHtmlPurifier().sanitize(html, {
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
