import { Migration } from '@mikro-orm/migrations';

export class Migration20261022225414 extends Migration {

  override name = 'Migration20261022225414';

  override up(): void | Promise<void> {
    this.addSql(`alter table "platform_job" add "heartbeat_at" timestamptz null;`);
    // A job running now counts as alive from when it started
    this.addSql(`update "platform_job" set "heartbeat_at" = "running_since" where "running_since" is not null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "platform_job" drop column "heartbeat_at";`);
  }

}
