import { Migration } from '@mikro-orm/migrations';

export class Migration20261230220622 extends Migration {

  override name = 'Migration20261230220622';

  override up(): void | Promise<void> {
    this.addSql(`alter table "step" add "single_container" jsonb null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "step" drop column "single_container";`);
  }

}
