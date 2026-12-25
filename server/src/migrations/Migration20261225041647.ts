import { Migration } from '@mikro-orm/migrations';

export class Migration20261225041647 extends Migration {

  override name = 'Migration20261225041647';

  override up(): void | Promise<void> {
    this.addSql(`alter table "assignment" add "is_closed" boolean not null default false, add "allow_late_submissions" boolean not null default false;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "assignment" drop column "is_closed", drop column "allow_late_submissions";`);
  }

}
