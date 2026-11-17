import { Migration } from '@mikro-orm/migrations';

export class Migration20261117014243 extends Migration {

  override name = 'Migration20261117014243';

  override up(): void | Promise<void> {
    this.addSql(`alter table "assignment" add "instructions" text null, add "instructions_format" text not null default 'RICH_TEXT';`);
    this.addSql(`alter table "assignment" add constraint "assignment_instructions_format_check" check ("instructions_format" in ('RICH_TEXT', 'HTML', 'PLAIN_TEXT'));`);

    this.addSql(`alter table "step" add "grading_notes" text null, add "grading_notes_format" text not null default 'RICH_TEXT';`);
    this.addSql(`alter table "step" add constraint "step_grading_notes_format_check" check ("grading_notes_format" in ('RICH_TEXT', 'HTML', 'PLAIN_TEXT'));`);

    this.addSql(`alter table "assignment_attachment" add "step_id" int null, add "kind" text not null default 'FILE', add "url" text null;`);
    this.addSql(`alter table "assignment_attachment" add constraint "assignment_attachment_step_id_foreign" foreign key ("step_id") references "step" ("id") on delete cascade;`);
    this.addSql(`alter table "assignment_attachment" alter column "mime_type" drop not null;`);
    this.addSql(`alter table "assignment_attachment" alter column "size_bytes" drop not null;`);
    this.addSql(`alter table "assignment_attachment" alter column "stored_name" drop not null;`);
    this.addSql(`create index "assignment_attachment_step_id_index" on "assignment_attachment" ("step_id");`);
    this.addSql(`alter table "assignment_attachment" add constraint "assignment_attachment_kind_check" check ("kind" in ('FILE', 'LINK'));`);
  }

  override down(): void | Promise<void> {
    // Links have no stored file, so they can't stay once those columns are required again
    this.addSql(`delete from "assignment_attachment" where "kind" = 'LINK';`);
    this.addSql(`alter table "assignment_attachment" drop constraint "assignment_attachment_step_id_foreign";`);

    this.addSql(`alter table "assignment" drop constraint "assignment_instructions_format_check";`);
    this.addSql(`alter table "assignment" drop column "instructions", drop column "instructions_format";`);

    this.addSql(`drop index "assignment_attachment_step_id_index";`);
    this.addSql(`alter table "assignment_attachment" drop constraint "assignment_attachment_kind_check";`);
    this.addSql(`alter table "assignment_attachment" drop column "step_id", drop column "kind", drop column "url";`);
    this.addSql(`alter table "assignment_attachment" alter column "stored_name" set not null;`);
    this.addSql(`alter table "assignment_attachment" alter column "mime_type" set not null;`);
    this.addSql(`alter table "assignment_attachment" alter column "size_bytes" set not null;`);

    this.addSql(`alter table "step" drop constraint "step_grading_notes_format_check";`);
    this.addSql(`alter table "step" drop column "grading_notes", drop column "grading_notes_format";`);
  }

}
