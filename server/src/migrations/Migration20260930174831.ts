import { Migration } from '@mikro-orm/migrations';

export class Migration20260930174831 extends Migration {

  override name = 'Migration20260930174831';

  override up(): void | Promise<void> {
    this.addSql(`create table "grading_run" ("id" serial primary key, "submission_id" int not null, "run_number" int not null, "trigger" text not null, "requested_by_id" int null, "status" text not null default 'QUEUED', "job_id" text null, "queued_at" timestamptz not null, "started_at" timestamptz null, "finished_at" timestamptz null, "grader_file_name" text null, "image" text null, "worker_id" text null, "exit_code" int null, "timed_out" boolean not null default false, "reported_score" double precision null, "final_score" double precision null, "feedback_html" text null, "raw_output" text null, "phase" text null, "error_reason" text null, "error_detail" text null, "stdout" text null, "stdout_truncated" boolean not null default false, "stderr" text null, "stderr_truncated" boolean not null default false);`);
    this.addSql(`create index "grading_run_queued_at_index" on "grading_run" ("queued_at");`);
    this.addSql(`create index "grading_run_status_index" on "grading_run" ("status");`);
    this.addSql(`create index "grading_run_submission_id_run_number_index" on "grading_run" ("submission_id", "run_number");`);

    this.addSql(`alter table "grading_run" add constraint "grading_run_submission_id_foreign" foreign key ("submission_id") references "submission" ("id") on delete cascade;`);
    this.addSql(`alter table "grading_run" add constraint "grading_run_requested_by_id_foreign" foreign key ("requested_by_id") references "user" ("id") on delete set null;`);
    this.addSql(`alter table "grading_run" add constraint "grading_run_trigger_check" check ("trigger" in ('SUBMISSION', 'REGRADE', 'RETRY_AFTER_CRASH'));`);
    this.addSql(`alter table "grading_run" add constraint "grading_run_status_check" check ("status" in ('QUEUED', 'RUNNING', 'AWAITING_REVIEW', 'GRADED', 'ERROR'));`);
    this.addSql(`alter table "grading_run" add constraint "grading_run_phase_check" check ("phase" in ('PREPARE', 'RUN', 'READ_OUTPUT'));`);

    // Backfill: one run per autograded submission, from the fields it already has.
    // There are no logs, exit codes or grader versions for these; none were saved before.
    this.addSql(`insert into "grading_run" ("submission_id", "run_number", "trigger", "status", "queued_at", "started_at", "finished_at", "error_reason", "final_score", "feedback_html")
      select s."id", 1, 'SUBMISSION', s."status", s."grading_queued_at", s."grading_started_at", s."grading_finished_at", s."grading_error",
        case when s."status" = 'GRADED' then s."grade" end,
        case when s."status" = 'GRADED' then s."feedback_html" end
      from "submission" s
      where s."grading_queued_at" is not null and s."status" in ('QUEUED', 'RUNNING', 'GRADED', 'ERROR');`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "grading_run" cascade;`);
  }

}
