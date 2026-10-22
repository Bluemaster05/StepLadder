import { Migration } from '@mikro-orm/migrations';

export class Migration20261021170732 extends Migration {

  override name = 'Migration20261021170732';

  override up(): void | Promise<void> {
    this.addSql(`create table "app_log" ("id" serial primary key, "created_at" timestamptz not null, "level" text not null, "source" text not null, "context" text null, "message" text not null, "stack" text null, "meta" jsonb null, "request_id" text null, "grading_run_id" int null, "submission_id" int null, "process_id" text not null);`);
    this.addSql(`create index "app_log_grading_run_id_index" on "app_log" ("grading_run_id");`);
    this.addSql(`create index "app_log_request_id_index" on "app_log" ("request_id");`);
    this.addSql(`create index "app_log_created_at_index" on "app_log" ("created_at");`);

    this.addSql(`create table "request_log" ("id" serial primary key, "request_id" text not null, "created_at" timestamptz not null, "method" text not null, "path" text not null, "route" text null, "query" jsonb null, "status_code" int not null, "duration_ms" int not null, "user_id" int null, "user_email" text null, "user_role" text null, "ip" text null, "user_agent" text null, "request_headers" jsonb null, "request_body" text null, "response_body" text null, "error_name" text null, "error_message" text null, "error_count" int not null default 0, "warn_count" int not null default 0);`);
    this.addSql(`alter table "request_log" add constraint "request_log_request_id_unique" unique ("request_id");`);
    this.addSql(`create index "request_log_user_id_index" on "request_log" ("user_id");`);
    this.addSql(`create index "request_log_status_code_index" on "request_log" ("status_code");`);
    this.addSql(`create index "request_log_created_at_index" on "request_log" ("created_at");`);

    this.addSql(`alter table "platform_settings" add "request_log_mode" text not null default 'ERRORS', add "log_retention_days" int not null default 30;`);
    this.addSql(`alter table "platform_settings" add constraint "platform_settings_request_log_mode_check" check ("request_log_mode" in ('ERRORS', 'ALL'));`);

    this.addSql(`alter table "grading_run" add "request_id" text null;`);

    this.addSql(`alter table "app_log" add constraint "app_log_level_check" check ("level" in ('FATAL', 'ERROR', 'WARN', 'INFO', 'DEBUG'));`);
    this.addSql(`alter table "app_log" add constraint "app_log_source_check" check ("source" in ('API', 'WORKER'));`);

    this.addSql(`alter table "request_log" add constraint "request_log_user_id_foreign" foreign key ("user_id") references "user" ("id") on delete set null;`);
    this.addSql(`alter table "request_log" add constraint "request_log_user_role_check" check ("user_role" in ('STUDENT', 'TEACHER', 'PLATFORM_ADMIN'));`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "app_log" cascade;`);
    this.addSql(`drop table if exists "request_log" cascade;`);

    this.addSql(`alter table "grading_run" drop column "request_id";`);

    this.addSql(`alter table "platform_settings" drop constraint "platform_settings_request_log_mode_check";`);
    this.addSql(`alter table "platform_settings" drop column "request_log_mode", drop column "log_retention_days";`);
  }

}
