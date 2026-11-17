import { Migration } from '@mikro-orm/migrations';

export class Migration20261117201035 extends Migration {
  override name = 'Migration20261117201035';

  override up(): void | Promise<void> {
    this.addSql(
      `create table "lab" ("id" serial primary key, "owner_id" int not null, "name" varchar(80) not null, "settings" jsonb not null, "build_command" text null, "total_points" int not null default 100, "grader_file_name" text null, "grader_original_name" text null, "source_config_id" int null, "created_at" timestamptz not null, "updated_at" timestamptz not null);`,
    );
    this.addSql(`create index "lab_owner_id_index" on "lab" ("owner_id");`);

    this.addSql(
      `create table "lab_sample" ("id" serial primary key, "lab_id" int not null, "name" varchar(80) not null, "kind" text not null, "text_content" text null, "file_name" text null, "original_name" text null, "expected_score" double precision null, "sort_order" int not null default 0, "created_at" timestamptz not null);`,
    );
    this.addSql(
      `create index "lab_sample_lab_id_index" on "lab_sample" ("lab_id");`,
    );

    this.addSql(
      `create table "lab_run" ("id" serial primary key, "lab_id" int not null, "sample_id" int not null, "status" text not null default 'QUEUED', "queued_at" timestamptz not null, "started_at" timestamptz null, "finished_at" timestamptz null, "job_id" text null, "worker_id" text null, "config_snapshot" jsonb null, "grader_file_name" text null, "image_tag" text null, "image_build_id" int null, "phase" text null, "exit_code" int null, "timed_out" boolean not null default false, "score" double precision null, "feedback_html" text null, "raw_output" text null, "error_reason" text null, "error_detail" text null, "stdout" text null, "stdout_truncated" boolean not null default false, "stderr" text null, "stderr_truncated" boolean not null default false, "report" text null, "report_truncated" boolean not null default false, "activity_status" text not null default 'NOT_REQUESTED', "activity_file_name" text null, "activity_bytes" int null, "activity_summary" jsonb null);`,
    );
    this.addSql(`create index "lab_run_status_index" on "lab_run" ("status");`);
    this.addSql(
      `create index "lab_run_sample_id_queued_at_index" on "lab_run" ("sample_id", "queued_at");`,
    );
    this.addSql(
      `create index "lab_run_lab_id_queued_at_index" on "lab_run" ("lab_id", "queued_at");`,
    );

    this.addSql(
      `alter table "app_log" drop constraint "app_log_source_check";`,
    );
    this.addSql(
      `alter table "app_log" add constraint "app_log_source_check" check ("source" in ('API', 'WORKER', 'SANDBOX'));`,
    );

    this.addSql(
      `alter table "lab" add constraint "lab_owner_id_foreign" foreign key ("owner_id") references "user" ("id") on delete cascade;`,
    );
    this.addSql(
      `alter table "lab" add constraint "lab_source_config_id_foreign" foreign key ("source_config_id") references "grader_config" ("id") on delete set null;`,
    );

    this.addSql(
      `alter table "lab_sample" add constraint "lab_sample_lab_id_foreign" foreign key ("lab_id") references "lab" ("id") on delete cascade;`,
    );
    this.addSql(
      `alter table "lab_sample" add constraint "lab_sample_kind_check" check ("kind" in ('ZIP', 'FILE', 'TEXT'));`,
    );

    this.addSql(
      `alter table "lab_run" add constraint "lab_run_lab_id_foreign" foreign key ("lab_id") references "lab" ("id") on delete cascade;`,
    );
    this.addSql(
      `alter table "lab_run" add constraint "lab_run_sample_id_foreign" foreign key ("sample_id") references "lab_sample" ("id") on delete cascade;`,
    );
    this.addSql(
      `alter table "lab_run" add constraint "lab_run_image_build_id_foreign" foreign key ("image_build_id") references "grader_image_build" ("id") on delete set null;`,
    );
    this.addSql(
      `alter table "lab_run" add constraint "lab_run_status_check" check ("status" in ('QUEUED', 'RUNNING', 'AWAITING_REVIEW', 'GRADED', 'ERROR'));`,
    );
    this.addSql(
      `alter table "lab_run" add constraint "lab_run_phase_check" check ("phase" in ('SETUP', 'PREPARE', 'RUN', 'READ_OUTPUT'));`,
    );
    this.addSql(
      `alter table "lab_run" add constraint "lab_run_activity_status_check" check ("activity_status" in ('NOT_REQUESTED', 'RECORDED', 'TRUNCATED', 'LOST', 'FAILED'));`,
    );
  }

  override down(): void | Promise<void> {
    this.addSql(
      `alter table "lab_sample" drop constraint "lab_sample_lab_id_foreign";`,
    );
    this.addSql(
      `alter table "lab_run" drop constraint "lab_run_lab_id_foreign";`,
    );
    this.addSql(
      `alter table "lab_run" drop constraint "lab_run_sample_id_foreign";`,
    );

    this.addSql(`drop table if exists "lab" cascade;`);
    this.addSql(`drop table if exists "lab_sample" cascade;`);
    this.addSql(`drop table if exists "lab_run" cascade;`);

    this.addSql(
      `alter table "app_log" drop constraint "app_log_source_check";`,
    );
    this.addSql(
      `alter table "app_log" add constraint "app_log_source_check" check ("source" in ('API', 'WORKER'));`,
    );
  }
}
