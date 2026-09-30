set names 'utf8';

create table "grading_type" ("id" serial primary key, "type" text not null);
alter table "grading_type" add constraint "grading_type_type_check" check ("type" in ('CHECKOFF', 'AUTOGRADE', 'NONE'));

create table "submission_type" ("id" serial primary key, "type" text not null);
alter table "submission_type" add constraint "submission_type_type_check" check ("type" in ('RichText', 'PlainText', 'FileUpload', 'None'));

create table "user" ("id" serial primary key, "email" varchar(255) not null, "hashed_password" varchar(255) not null, "role" text not null default 'STUDENT', "created_at" timestamptz not null, "updated_at" timestamptz not null);
alter table "user" add constraint "user_role_check" check ("role" in ('STUDENT', 'TEACHER', 'PLATFORM_ADMIN'));

create table "refresh_token" ("id" serial primary key, "user_id" int not null, "token_hash" varchar(64) not null, "expires_at" timestamptz not null, "is_revoked" boolean not null default false, "replaced_by_token_hash" varchar(64) null, "created_at" timestamptz not null);
create index "refresh_token_token_hash_index" on "refresh_token" ("token_hash");

create table "course" ("id" serial primary key, "title" varchar(50) not null, "sequence_number" int null, "semester" text null, "year" int null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "teacher_id" int not null);
alter table "course" add constraint "course_semester_check" check ("semester" in ('Summer', 'Fall', 'Winter'));

create table "course_membership" ("id" serial primary key, "course_id" int not null, "user_id" int not null, "role" text not null default 'STUDENT', "created_at" timestamptz not null, "updated_at" timestamptz not null);
alter table "course_membership" add constraint "course_membership_course_id_user_id_unique" unique ("course_id", "user_id");
alter table "course_membership" add constraint "course_membership_role_check" check ("role" in ('STUDENT', 'TEACHING_ASSISTANT'));

create table "assignment" ("id" serial primary key, "title" varchar(50) not null, "due_date" timestamptz null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "visable_to_students" boolean not null default false, "step_progression_mode" text not null default 'FREE', "course_id" int not null);
alter table "assignment" add constraint "assignment_step_progression_mode_check" check ("step_progression_mode" in ('FREE', 'SEQUENTIAL'));

create table "step" ("id" serial primary key, "content_type" text not null default 'RICH_TEXT', "step_html" text null, "points" int not null, "max_attempts" varchar(255) null, "order" int not null, "grading_file_name" varchar(255) null, "completion_criterion" text not null default 'MANUAL_CHECKOFF', "unlocked_attempts" int null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "submission_type_id" int not null, "grading_type_id" int not null, "assignment_id" int not null);
alter table "step" add constraint "step_content_type_check" check ("content_type" in ('HTML', 'RICH_TEXT'));
alter table "step" add constraint "step_completion_criterion_check" check ("completion_criterion" in ('MANUAL_CHECKOFF', 'FULL_POINTS', 'ATTEMPT_THRESHOLD'));

create table "solution" ("id" serial primary key, "attempts" int not null default 0, "is_complete" boolean not null default false, "user_id" int not null, "step_id" int not null);
alter table "solution" add constraint "solution_user_id_step_id_unique" unique ("user_id", "step_id");

create table "submission" ("id" serial primary key, "content" text null, "grade" int null, "feedback_html" text not null, "status" text not null default 'AWAITING_REVIEW', "grading_error" text null, "grading_queued_at" timestamptz null, "grading_started_at" timestamptz null, "grading_finished_at" timestamptz null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "solution_id" int not null);
alter table "submission" add constraint "submission_status_check" check ("status" in ('QUEUED', 'RUNNING', 'AWAITING_REVIEW', 'GRADED', 'ERROR'));

create table "grading_run" ("id" serial primary key, "submission_id" int not null, "run_number" int not null, "trigger" text not null, "requested_by_id" int null, "status" text not null default 'QUEUED', "job_id" text null, "queued_at" timestamptz not null, "started_at" timestamptz null, "finished_at" timestamptz null, "grader_file_name" text null, "image" text null, "worker_id" text null, "exit_code" int null, "timed_out" boolean not null default false, "reported_score" double precision null, "final_score" double precision null, "feedback_html" text null, "raw_output" text null, "phase" text null, "error_reason" text null, "error_detail" text null, "stdout" text null, "stdout_truncated" boolean not null default false, "stderr" text null, "stderr_truncated" boolean not null default false);
create index "grading_run_queued_at_index" on "grading_run" ("queued_at");
create index "grading_run_status_index" on "grading_run" ("status");
create index "grading_run_submission_id_run_number_index" on "grading_run" ("submission_id", "run_number");
alter table "grading_run" add constraint "grading_run_trigger_check" check ("trigger" in ('SUBMISSION', 'REGRADE', 'RETRY_AFTER_CRASH'));
alter table "grading_run" add constraint "grading_run_status_check" check ("status" in ('QUEUED', 'RUNNING', 'AWAITING_REVIEW', 'GRADED', 'ERROR'));
alter table "grading_run" add constraint "grading_run_phase_check" check ("phase" in ('PREPARE', 'RUN', 'READ_OUTPUT'));

alter table "refresh_token" add constraint "refresh_token_user_id_foreign" foreign key ("user_id") references "user" ("id") on delete cascade;

alter table "course" add constraint "course_teacher_id_foreign" foreign key ("teacher_id") references "user" ("id");

alter table "course_membership" add constraint "course_membership_course_id_foreign" foreign key ("course_id") references "course" ("id");
alter table "course_membership" add constraint "course_membership_user_id_foreign" foreign key ("user_id") references "user" ("id");

alter table "assignment" add constraint "assignment_course_id_foreign" foreign key ("course_id") references "course" ("id");

alter table "step" add constraint "step_submission_type_id_foreign" foreign key ("submission_type_id") references "submission_type" ("id");
alter table "step" add constraint "step_grading_type_id_foreign" foreign key ("grading_type_id") references "grading_type" ("id");
alter table "step" add constraint "step_assignment_id_foreign" foreign key ("assignment_id") references "assignment" ("id");

alter table "solution" add constraint "solution_user_id_foreign" foreign key ("user_id") references "user" ("id");
alter table "solution" add constraint "solution_step_id_foreign" foreign key ("step_id") references "step" ("id");

alter table "submission" add constraint "submission_solution_id_foreign" foreign key ("solution_id") references "solution" ("id");

alter table "grading_run" add constraint "grading_run_submission_id_foreign" foreign key ("submission_id") references "submission" ("id") on delete cascade;
alter table "grading_run" add constraint "grading_run_requested_by_id_foreign" foreign key ("requested_by_id") references "user" ("id") on delete set null;
