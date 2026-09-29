import { Migration } from '@mikro-orm/migrations';

export class Migration20260929185054 extends Migration {

  override name = 'Migration20260929185054';

  override up(): void | Promise<void> {
    this.addSql(`alter table "step" add "min_score" int null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "step" drop column "min_score";`);
  }

}
