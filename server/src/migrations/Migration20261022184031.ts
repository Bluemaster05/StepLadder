import { Migration } from '@mikro-orm/migrations';
import {
  isRichTextDoc,
  sanitizeFeedbackHtml,
  sanitizeStepHtml,
} from '../common/functions/sanitizeHtml';

const HTML_PATTERN = '<[a-zA-Z!/?]';

export class Migration20261022184031 extends Migration {

  override name = 'Migration20261022184031';

  override async up(): Promise<void> {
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
          [sanitizeStepHtml(content), step.id],
        );
      }
    }

    for (const table of ['submission', 'grading_run']) {
      const rows = await this.execute(
        `select "id", "feedback_html" from "${table}" where "feedback_html" ~ ?;`,
        [HTML_PATTERN],
      );
      for (const row of rows) {
        await this.execute(
          `update "${table}" set "feedback_html" = ? where "id" = ?;`,
          [sanitizeFeedbackHtml(String(row.feedback_html)), row.id],
        );
      }
    }
  }

  override down(): void | Promise<void> {
    // Sanitized HTML is not restored
    this.addSql(`update "step" set "step_html" = "step_rich_text" where "content_type" = 'RICH_TEXT' and "step_rich_text" is not null;`);
    this.addSql(`alter table "step" drop column "step_rich_text";`);
  }

}
