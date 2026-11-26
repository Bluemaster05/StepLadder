import { Migration } from '@mikro-orm/migrations';

export class Migration20261118211949 extends Migration {

  override name = 'Migration20261118211949';

  override up(): void | Promise<void> {
    this.addSql(`create table "sandbox_session" ("id" serial primary key, "owner_id" int not null, "lab_id" int not null, "sample_id" int not null, "status" text not null default 'STARTING', "container_id" text null, "config_snapshot" jsonb null, "started_at" timestamptz not null, "last_activity_at" timestamptz not null, "ended_at" timestamptz null, "end_reason" text null, "error" text null);`);
    this.addSql(`create index "sandbox_session_status_index" on "sandbox_session" ("status");`);
    this.addSql(`create index "sandbox_session_owner_id_status_index" on "sandbox_session" ("owner_id", "status");`);

    this.addSql(`alter table "platform_settings" add "sandbox_shell_enabled" boolean not null default true, add "max_sandbox_sessions" int not null default 5;`);

    this.addSql(`alter table "sandbox_session" add constraint "sandbox_session_owner_id_foreign" foreign key ("owner_id") references "user" ("id") on delete cascade;`);
    this.addSql(`alter table "sandbox_session" add constraint "sandbox_session_lab_id_foreign" foreign key ("lab_id") references "lab" ("id") on delete cascade;`);
    this.addSql(`alter table "sandbox_session" add constraint "sandbox_session_sample_id_foreign" foreign key ("sample_id") references "lab_sample" ("id") on delete cascade;`);
    this.addSql(`alter table "sandbox_session" add constraint "sandbox_session_status_check" check ("status" in ('STARTING', 'READY', 'ENDED'));`);
    this.addSql(`alter table "sandbox_session" add constraint "sandbox_session_end_reason_check" check ("end_reason" in ('USER', 'IDLE', 'MAX_AGE', 'CONTAINER_STOPPED', 'ERROR', 'SERVER_RESTART'));`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "sandbox_session" cascade;`);

    this.addSql(`alter table "platform_settings" drop column "sandbox_shell_enabled", drop column "max_sandbox_sessions";`);
  }

}
