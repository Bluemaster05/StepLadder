import { Migration } from '@mikro-orm/migrations';

export class Migration20261221211157 extends Migration {

  override name = 'Migration20261221211157';

  override up(): void | Promise<void> {
    this.addSql(`create table "mail_settings" ("id" int not null, "host" varchar(255) null, "port" int not null default 587, "secure" boolean not null default false, "username" varchar(255) null, "password_encrypted" text null, "from_address" varchar(255) not null default 'StepLadder <noreply@localhost>', "time_zone" varchar(64) null, "updated_at" timestamptz not null, primary key ("id"));`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "mail_settings" cascade;`);
  }

}
