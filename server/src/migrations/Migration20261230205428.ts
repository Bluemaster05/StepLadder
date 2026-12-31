import { Migration } from '@mikro-orm/migrations';

export class Migration20261230205428 extends Migration {

  override name = 'Migration20261230205428';

  override up(): void | Promise<void> {
    this.addSql(`alter table "submission" add "is_on_hold" boolean not null default false;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "submission" drop column "is_on_hold";`);
  }

}
