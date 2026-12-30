import { BadRequestException } from '@nestjs/common';
import createDOMPurify, { type Config, type DOMPurify } from 'dompurify';
import { JSDOM } from 'jsdom';
import { isTooComplexHtml } from './htmlCost';

const DOCTYPE_PATTERN = /^\s*<!doctype html[^>]*>/i;
const DOCUMENT_PATTERN = /<(?:!doctype|html|head|body)[\s>]/i;
const TAG_PATTERN = /<[a-z!/?]/i;

// A jsdom window keeps growing as it is used, so the purifier moves to a fresh one now and then
const SANITIZES_PER_WINDOW = 500;

const FEEDBACK_CONFIG: Config = {
  USE_PROFILES: { html: true },
  // Keeps a leading <style>, which the parser would otherwise drop
  FORCE_BODY: true,
  FORBID_TAGS: ['link', 'form'],
};

let window: JSDOM['window'] | undefined;
let purifier: DOMPurify | undefined;
let sanitizeCount = 0;

function getPurifier(): DOMPurify {
  if (!purifier || sanitizeCount >= SANITIZES_PER_WINDOW) {
    window?.close();
    window = new JSDOM('').window;
    purifier = createDOMPurify(window);
    // A <link> may only load a stylesheet; preload, prefetch and the rest lose their href.
    purifier.addHook('afterSanitizeAttributes', (node) => {
      if (
        node.nodeName === 'LINK' &&
        node.getAttribute('rel')?.trim().toLowerCase() !== 'stylesheet'
      ) {
        node.removeAttribute('href');
      }
    });
    sanitizeCount = 0;
  }
  sanitizeCount++;
  return purifier;
}

/**
 * Cleans a teacher's HTML step page. Styles, stylesheets and markup stay;
 * scripts, event handlers, javascript: URLs, frames and forms are removed.
 * A full document keeps its <html>, <head> and doctype, a fragment stays a fragment.
 * A page too complex to clean is refused.
 */
export function sanitizeStepHtml(html: string): string {
  if (isTooComplexHtml(html)) {
    throw new BadRequestException(
      'This HTML is too complex to save. Use fewer elements or shallower nesting and try again.',
    );
  }
  const wholeDocument = DOCUMENT_PATTERN.test(html);
  const clean = getPurifier().sanitize(html, {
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
 * TipTap JSON and plain text are returned as written, so text like
 * "Expected List<Integer>" or "a & b" isn't stripped or escaped. HTML too complex to clean
 * is kept as its text, so a grade is never lost over it.
 */
export function sanitizeFeedbackHtml(feedback: string): string {
  if (isRichTextDoc(feedback) || !TAG_PATTERN.test(feedback)) return feedback;
  if (isTooComplexHtml(feedback)) return withoutTags(feedback);
  const purifier = getPurifier();
  const fragment = purifier.sanitize(feedback, {
    ...FEEDBACK_CONFIG,
    // Some removed elements take what's inside with them, which has to be seen here
    FORBID_CONTENTS: [],
    RETURN_DOM_FRAGMENT: true,
  });
  if (
    fragment &&
    !fragment.querySelector('*') &&
    purifier.removed.every(isTextLikeTag)
  ) {
    return feedback;
  }
  return purifier.sanitize(feedback, FEEDBACK_CONFIG);
}

/** The text between the tags, with nothing left that a browser would read as a tag. */
function withoutTags(html: string): string {
  return html
    .replace(/<[^<>]*>/g, ' ')
    .replace(/<(?=[a-z!/?])/gi, '< ')
    .trim();
}

/**
 * Whether a removed node is text that only looks like a tag, such as <Integer>
 * or <module>: an element HTML doesn't know, with no event handlers.
 */
function isTextLikeTag(removed: DOMPurify['removed'][number]): boolean {
  if (!('element' in removed)) return false;
  const node = removed.element;
  if (Object.prototype.toString.call(node) !== '[object HTMLUnknownElement]') {
    return false;
  }
  return Array.from((node as Element).attributes).every(
    (attribute) => !attribute.name.toLowerCase().startsWith('on'),
  );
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
