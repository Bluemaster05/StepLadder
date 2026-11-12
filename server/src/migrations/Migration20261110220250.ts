import { Migration } from '@mikro-orm/migrations';

export class Migration20261110220250 extends Migration {

  override name = 'Migration20261110220250';

  override up(): void | Promise<void> {
    this.addSql(`alter table "grader_config" add "notes" text null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "grader_config" drop column "notes";`);
  }

}
