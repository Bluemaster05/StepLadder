import { Migration } from '@mikro-orm/migrations';

export class Migration20261001164003 extends Migration {

  override name = 'Migration20261001164003';

  override up(): void | Promise<void> {
    this.addSql(`alter table "platform_settings" add "max_upload_mb" int not null default 500;`);

    this.addSql(`alter table "step" add "max_upload_mb" int not null default 50;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "platform_settings" drop column "max_upload_mb";`);

    this.addSql(`alter table "step" drop column "max_upload_mb";`);
  }

}
