import { Migration } from '@mikro-orm/migrations';

export class Migration20261110211957 extends Migration {

  override name = 'Migration20261110211957';

  override up(): void | Promise<void> {
    this.addSql(`create table "grader_image_build" ("id" serial primary key, "tag" text not null, "kind" text not null, "parent_tag" text not null, "dockerfile" text not null, "zip_file_name" text null, "zip_sha256" text null, "status" text not null default 'QUEUED', "log" text null, "log_truncated" boolean not null default false, "error" text null, "size_bytes" double precision null, "queued_at" timestamptz not null, "started_at" timestamptz null, "finished_at" timestamptz null, "last_used_at" timestamptz null, "created_at" timestamptz not null);`);
    this.addSql(`alter table "grader_image_build" add constraint "grader_image_build_tag_unique" unique ("tag");`);
    this.addSql(`create index "grader_image_build_status_index" on "grader_image_build" ("status");`);

    this.addSql(`alter table "platform_settings" add "max_build_seconds" int not null default 900, add "max_build_memory_mb" int not null default 2048, add "max_image_mb" int not null default 4096;`);

    this.addSql(`alter table "grader_config" add "setup_command" text null;`);

    this.addSql(`alter table "step" add "grading_file_sha256" text null, add "build_command" text null;`);

    this.addSql(`alter table "grading_run" drop constraint "grading_run_phase_check";`);
    this.addSql(`alter table "grading_run" add "image_tag" text null, add "image_build_id" int null;`);
    this.addSql(`alter table "grading_run" add constraint "grading_run_image_build_id_foreign" foreign key ("image_build_id") references "grader_image_build" ("id") on delete set null;`);
    this.addSql(`alter table "grading_run" add constraint "grading_run_phase_check" check ("phase" in ('SETUP', 'PREPARE', 'RUN', 'READ_OUTPUT'));`);

    this.addSql(`alter table "grader_image_build" add constraint "grader_image_build_kind_check" check ("kind" in ('SETUP', 'GRADER'));`);
    this.addSql(`alter table "grader_image_build" add constraint "grader_image_build_status_check" check ("status" in ('QUEUED', 'BUILDING', 'READY', 'FAILED'));`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "grading_run" drop constraint "grading_run_image_build_id_foreign";`);

    this.addSql(`drop table if exists "grader_image_build" cascade;`);

    this.addSql(`alter table "grader_config" drop column "setup_command";`);

    this.addSql(`alter table "grading_run" drop constraint "grading_run_phase_check";`);
    this.addSql(`alter table "grading_run" drop column "image_tag", drop column "image_build_id";`);
    this.addSql(`alter table "grading_run" add constraint "grading_run_phase_check" check ("phase" in ('PREPARE', 'RUN', 'READ_OUTPUT'));`);

    this.addSql(`alter table "platform_settings" drop column "max_build_seconds", drop column "max_build_memory_mb", drop column "max_image_mb";`);

    this.addSql(`alter table "step" drop column "grading_file_sha256", drop column "build_command";`);
  }

}
