import { Migration } from '@mikro-orm/migrations';

export class Migration20261204122931 extends Migration {

  override name = 'Migration20261204122931';

  override up(): void | Promise<void> {
    this.addSql(`alter table "course" add "archived_at" timestamptz null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "course" drop column "archived_at";`);
  }

}
