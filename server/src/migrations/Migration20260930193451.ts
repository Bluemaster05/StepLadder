import { Migration } from '@mikro-orm/migrations';

export class Migration20260930193451 extends Migration {

  override name = 'Migration20260930193451';

  override up(): void | Promise<void> {
    this.addSql(`create table "platform_settings" ("id" int not null, "max_grader_timeout_seconds" int not null, "max_grader_memory_mb" int not null, "updated_at" timestamptz not null, primary key ("id"));`);

    this.addSql(`create table "grader_config" ("id" serial primary key, "name" varchar(80) not null, "description" text null, "is_system_default" boolean not null default false, "owner_id" int null, "image" text not null, "network_access" text not null, "timeout_seconds" int not null, "memory_mb" int not null, "input_file_path" text not null, "output_file_path" text not null, "report_file_path" text null, "student_dir" text not null, "grader_dir" text not null, "text_answer_file_name" text not null, "command" text not null, "working_dir" text not null, "unwrap_single_folder" boolean not null, "created_at" timestamptz not null, "updated_at" timestamptz not null);`);
    this.addSql(`create index "grader_config_owner_id_index" on "grader_config" ("owner_id");`);

    this.addSql(`alter table "step" add "grader_config_id" int null;`);
    this.addSql(`alter table "step" add constraint "step_grader_config_id_foreign" foreign key ("grader_config_id") references "grader_config" ("id") on delete set null;`);

    this.addSql(`alter table "grading_run" add "config_snapshot" jsonb null, add "report" text null, add "report_truncated" boolean not null default false;`);

    this.addSql(`alter table "grader_config" add constraint "grader_config_owner_id_foreign" foreign key ("owner_id") references "user" ("id") on delete cascade;`);
    this.addSql(`alter table "grader_config" add constraint "grader_config_network_access_check" check ("network_access" in ('NONE', 'FULL'));`);

    // At most one app-wide default
    this.addSql(`create unique index "grader_config_single_system_default" on "grader_config" ("is_system_default") where "is_system_default";`);

    // The default config: exactly how grading worked before configs, so existing graders keep working
    this.addSql(`insert into "grader_config" ("name", "description", "is_system_default", "owner_id", "image", "network_access", "timeout_seconds", "memory_mb", "input_file_path", "output_file_path", "report_file_path", "student_dir", "grader_dir", "text_answer_file_name", "command", "working_dir", "unwrap_single_folder", "created_at", "updated_at")
      values ('App default', 'Used by every autograded step that does not choose its own config.', true, null, 'node:20-bullseye', 'NONE', 200, 512, 'teachers/assignment.json', 'out/out.json', null, 'student', 'teachers', 'answer.txt', 'bash teachers/run.sh', '.', true, now(), now());`);
    this.addSql(`insert into "platform_settings" ("id", "max_grader_timeout_seconds", "max_grader_memory_mb", "updated_at") values (1, 600, 2048, now());`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "step" drop constraint "step_grader_config_id_foreign";`);

    this.addSql(`drop table if exists "platform_settings" cascade;`);
    this.addSql(`drop table if exists "grader_config" cascade;`);

    this.addSql(`alter table "grading_run" drop column "config_snapshot", drop column "report", drop column "report_truncated";`);

    this.addSql(`alter table "step" drop column "grader_config_id";`);
  }

}
