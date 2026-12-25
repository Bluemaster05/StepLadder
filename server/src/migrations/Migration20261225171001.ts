import { Migration } from '@mikro-orm/migrations';

export class Migration20261225171001 extends Migration {

  override name = 'Migration20261225171001';

  override up(): void | Promise<void> {
    this.addSql(`alter table "assignment" add "open_date" timestamptz null, add "before_open" text not null default 'HIDE_ASSIGNMENT';`);
    this.addSql(`alter table "assignment" add constraint "assignment_before_open_check" check ("before_open" in ('HIDE_ASSIGNMENT', 'HIDE_STEPS'));`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "assignment" drop constraint "assignment_before_open_check";`);
    this.addSql(`alter table "assignment" drop column "open_date", drop column "before_open";`);
  }

}
