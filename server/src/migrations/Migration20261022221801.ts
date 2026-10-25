import { Migration } from '@mikro-orm/migrations';

export class Migration20261022221801 extends Migration {

  override name = 'Migration20261022221801';

  override up(): void | Promise<void> {
    this.addSql(`create table "platform_job" ("key" text not null, "enabled" boolean not null default true, "every_minutes" int not null, "next_run_at" timestamptz not null, "running_since" timestamptz null, "updated_at" timestamptz not null, primary key ("key"));`);

    this.addSql(`create table "job_run" ("id" serial primary key, "job_key" text not null, "trigger" text not null, "triggered_by_id" int null, "triggered_by_email" text null, "status" text not null default 'RUNNING', "started_at" timestamptz not null, "finished_at" timestamptz null, "result" jsonb null, "error" text null, "process_id" text not null);`);
    this.addSql(`create index "job_run_job_key_started_at_index" on "job_run" ("job_key", "started_at");`);

    this.addSql(`alter table "job_run" add constraint "job_run_triggered_by_id_foreign" foreign key ("triggered_by_id") references "user" ("id") on delete set null;`);
    this.addSql(`alter table "job_run" add constraint "job_run_trigger_check" check ("trigger" in ('SCHEDULED', 'MANUAL'));`);
    this.addSql(`alter table "job_run" add constraint "job_run_status_check" check ("status" in ('RUNNING', 'SUCCEEDED', 'FAILED'));`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "platform_job" cascade;`);
    this.addSql(`drop table if exists "job_run" cascade;`);
  }

}
