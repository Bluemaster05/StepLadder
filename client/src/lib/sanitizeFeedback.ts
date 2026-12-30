import DOMPurify, { type Config } from 'dompurify';

/**
 * The server's feedback rules (server/src/common/functions/sanitizeHtml.ts),
 * plus no <style>: inline feedback isn't in an iframe, so a style tag would
 * restyle the whole page. Style attributes stay, for graders' colors, so show
 * the result in a box it can't get out of (see .htmlFeedback in grade-overview).
 */
const INLINE_FEEDBACK_CONFIG: Config = {
  USE_PROFILES: { html: true },
  FORCE_BODY: true,
  FORBID_TAGS: ['style', 'link', 'form'],
};

/**
 * Cleans HTML feedback for showing inline. Returns null when the feedback is
 * plain text that only looks like markup, such as "Expected List<Integer>",
 * so it can be shown as text. Browser only.
 */
export function sanitizeInlineFeedback(feedback: string): string | null {
  const fragment = DOMPurify.sanitize(feedback, {
    ...INLINE_FEEDBACK_CONFIG,
    // Some removed elements take what's inside with them, which has to be seen here
    FORBID_CONTENTS: [],
    RETURN_DOM_FRAGMENT: true,
  });
  if (fragment && !fragment.querySelector('*') && DOMPurify.removed.every(isTextLikeTag)) {
    return null;
  }
  return DOMPurify.sanitize(feedback, INLINE_FEEDBACK_CONFIG);
}

/** Feedback as a single line of plain text, for previews. Browser only. */
export function feedbackToPlainText(feedback: string): string {
  const clean = sanitizeInlineFeedback(feedback);
  // Blocks and line breaks end a line, so keep the words on either side apart
  const spaced = clean?.replace(/<\/(?:p|div|li|h[1-6]|tr|t[dh]|pre|blockquote)>|<br\s*\/?>/gi, '$& ');
  const text =
    spaced === undefined
      ? feedback
      : new DOMParser().parseFromString(spaced, 'text/html').body.textContent ?? '';
  return text.replace(/\s+/g, ' ').trim();
}

/** An element HTML doesn't know, with no event handlers, such as <Integer>. */
function isTextLikeTag(removed: (typeof DOMPurify.removed)[number]): boolean {
  if (!('element' in removed)) return false;
  const node = removed.element;
  if (!(node instanceof HTMLUnknownElement)) return false;
  return Array.from(node.attributes).every(
    (attribute) => !attribute.name.toLowerCase().startsWith('on')
  );
}
