import { Migration } from '@mikro-orm/migrations';

export class Migration20261227192446 extends Migration {

  override name = 'Migration20261227192446';

  override up(): void | Promise<void> {
    this.addSql(`alter table "solution" add "cooldown_reset_at" timestamptz null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "solution" drop column "cooldown_reset_at";`);
  }

}
