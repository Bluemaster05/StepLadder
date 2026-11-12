import createDOMPurify, { type Config, type DOMPurify } from 'dompurify';
import { JSDOM } from 'jsdom';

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

/**
 * The shared DOMPurify instance, on a jsdom window that is replaced now and then. The
 * server's step-page sanitizer uses it too, so there is one jsdom setup.
 */
export function getHtmlPurifier(): DOMPurify {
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
 * Cleans grading feedback, which may be HTML, plain text or a TipTap JSON doc.
 * TipTap JSON and plain text are returned as written, so text like
 * "Expected List<Integer>" or "a & b" isn't stripped or escaped.
 */
export function sanitizeFeedbackHtml(feedback: string): string {
  if (isRichTextDoc(feedback) || !TAG_PATTERN.test(feedback)) return feedback;
  const purifier = getHtmlPurifier();
  const fragment = purifier.sanitize(feedback, {
    ...FEEDBACK_CONFIG,
    RETURN_DOM_FRAGMENT: true,
  });
  if (!fragment.querySelector('*') && purifier.removed.every(isTextLikeTag)) {
    return feedback;
  }
  return purifier.sanitize(feedback, FEEDBACK_CONFIG);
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
