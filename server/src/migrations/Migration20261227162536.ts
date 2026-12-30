import { Migration } from '@mikro-orm/migrations';

export class Migration20261227162536 extends Migration {

  override name = 'Migration20261227162536';

  override up(): void | Promise<void> {
    this.addSql(`alter table "step" add "resubmit_cooldown_minutes" int null, add "grading_delay_minutes" int null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "step" drop column "resubmit_cooldown_minutes", drop column "grading_delay_minutes";`);
  }

}
