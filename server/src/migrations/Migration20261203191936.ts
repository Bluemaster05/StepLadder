import { Migration } from '@mikro-orm/migrations';

export class Migration20261203191936 extends Migration {

  override name = 'Migration20261203191936';

  override up(): void | Promise<void> {
    this.addSql(`create table "storage_snapshot" ("kind" text not null, "data" jsonb null, "measured_at" timestamptz null, "requested_at" timestamptz null, "pending_removal" jsonb not null default '[]', primary key ("kind"));`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "storage_snapshot" cascade;`);
  }

}
