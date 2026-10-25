import { Migration } from '@mikro-orm/migrations';

export class Migration20261023150351 extends Migration {

  override name = 'Migration20261023150351';

  override up(): void | Promise<void> {
    this.addSql(`alter table "platform_job" add "cron" text null, add "timezone" text null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "platform_job" drop column "cron", drop column "timezone";`);
  }

}
