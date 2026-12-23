import { Migration } from '@mikro-orm/migrations';
import createDOMPurify, {
  type Config,
  type DOMPurify,
} from 'dompurify';
import { JSDOM } from 'jsdom';

// A frozen copy of src/common/functions/sanitizeHtml.ts as of this migration,
// so later changes to the app's sanitizer don't change what this migration does.

const DOCTYPE_PATTERN = /^\s*<!doctype html[^>]*>/i;
const DOCUMENT_PATTERN = /<(?:!doctype|html|head|body)[\s>]/i;
const TAG_PATTERN = /<[a-z!/?]/i;
const HTML_ROW_PATTERN = '<[a-zA-Z!/?]';

const FEEDBACK_CONFIG: Config = {
  USE_PROFILES: { html: true },
  FORCE_BODY: true,
  FORBID_TAGS: ['link', 'form'],
};

function createPurifier(window: JSDOM['window']): DOMPurify {
  const purifier = createDOMPurify(window);
  purifier.addHook('afterSanitizeAttributes', (node) => {
    if (
      node.nodeName === 'LINK' &&
      node.getAttribute('rel')?.trim().toLowerCase() !== 'stylesheet'
    ) {
      node.removeAttribute('href');
    }
  });
  return purifier;
}

function sanitizeStepHtml(purifier: DOMPurify, html: string): string {
  const wholeDocument = DOCUMENT_PATTERN.test(html);
  const clean = purifier.sanitize(html, {
    WHOLE_DOCUMENT: wholeDocument,
    FORCE_BODY: !wholeDocument,
    ADD_TAGS: ['link'],
    ADD_ATTR: ['rel'],
    FORBID_TAGS: ['form', 'iframe', 'frame', 'object', 'embed', 'base', 'meta'],
  });
  return wholeDocument && DOCTYPE_PATTERN.test(html)
    ? `<!DOCTYPE html>\n${clean}`
    : clean;
}

function sanitizeFeedbackHtml(purifier: DOMPurify, feedback: string): string {
  if (isRichTextDoc(feedback) || !TAG_PATTERN.test(feedback)) return feedback;
  const fragment = purifier.sanitize(feedback, {
    ...FEEDBACK_CONFIG,
    RETURN_DOM_FRAGMENT: true,
  });
  if (fragment && !fragment.querySelector('*') && purifier.removed.every(isTextLikeTag)) {
    return feedback;
  }
  return purifier.sanitize(feedback, FEEDBACK_CONFIG);
}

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

function isRichTextDoc(value: string): boolean {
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

export class Migration20261022184031 extends Migration {

  override name = 'Migration20261022184031';

  override async up(): Promise<void> {
    const window = new JSDOM('').window;
    const purifier = createPurifier(window);

    await this.execute(`alter table "step" add "step_rich_text" text null;`);

    // TipTap docs move to their own column; everything left in step_html is an HTML page
    const steps = await this.execute(
      `select "id", "step_html" from "step" where "step_html" is not null and "step_html" <> '';`,
    );
    for (const step of steps) {
      const content = String(step.step_html);
      if (isRichTextDoc(content)) {
        await this.execute(
          `update "step" set "step_rich_text" = ?, "step_html" = null, "content_type" = 'RICH_TEXT' where "id" = ?;`,
          [content, step.id],
        );
      } else {
        // Includes RICH_TEXT steps that held an HTML string; they are shown as HTML from now on
        await this.execute(
          `update "step" set "step_html" = ?, "content_type" = 'HTML' where "id" = ?;`,
          [sanitizeStepHtml(purifier, content), step.id],
        );
      }
    }

    for (const table of ['submission', 'grading_run']) {
      const rows = await this.execute(
        `select "id", "feedback_html" from "${table}" where "feedback_html" ~ ?;`,
        [HTML_ROW_PATTERN],
      );
      for (const row of rows) {
        const feedback = String(row.feedback_html);
        const clean = sanitizeFeedbackHtml(purifier, feedback);
        if (clean !== feedback) {
          await this.execute(
            `update "${table}" set "feedback_html" = ? where "id" = ?;`,
            [clean, row.id],
          );
        }
      }
    }

    window.close();
  }

  override down(): void | Promise<void> {
    // One-way parts of up(), which this does not undo: removed markup stays
    // removed, and RICH_TEXT steps that held an HTML string stay HTML steps.
    // Since up(), a RICH_TEXT step's step_html is always null, so nothing is overwritten here.
    this.addSql(`update "step" set "step_html" = "step_rich_text" where "content_type" = 'RICH_TEXT' and "step_rich_text" is not null;`);
    this.addSql(`alter table "step" drop column "step_rich_text";`);
  }

}
