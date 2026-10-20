import { Migration } from '@mikro-orm/migrations';

export class Migration20261020191143 extends Migration {

  override name = 'Migration20261020191143';

  override up(): void | Promise<void> {
    this.addSql(`alter table "step" add "title" varchar(255) null, add "is_draft" boolean not null default false;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "step" drop column "title", drop column "is_draft";`);
  }

}
