set names 'utf8';

create table "app_log" ("id" serial primary key, "created_at" timestamptz not null, "level" text not null, "source" text not null, "context" text null, "message" text not null, "stack" text null, "meta" jsonb null, "request_id" text null, "grading_run_id" int null, "submission_id" int null, "process_id" text not null);
create index "app_log_grading_run_id_index" on "app_log" ("grading_run_id");
create index "app_log_request_id_index" on "app_log" ("request_id");
create index "app_log_created_at_index" on "app_log" ("created_at");
alter table "app_log" add constraint "app_log_level_check" check ("level" in ('FATAL', 'ERROR', 'WARN', 'INFO', 'DEBUG'));
alter table "app_log" add constraint "app_log_source_check" check ("source" in ('API', 'WORKER', 'SANDBOX'));

create table "grader_image_build" ("id" serial primary key, "tag" text not null, "kind" text not null, "parent_tag" text not null, "dockerfile" text not null, "zip_file_name" text null, "zip_sha256" text null, "status" text not null default 'QUEUED', "log" text null, "log_truncated" boolean not null default false, "error" text null, "retryable" boolean not null default false, "size_bytes" double precision null, "queued_at" timestamptz not null, "started_at" timestamptz null, "finished_at" timestamptz null, "last_used_at" timestamptz null, "created_at" timestamptz not null);
alter table "grader_image_build" add constraint "grader_image_build_tag_unique" unique ("tag");
create index "grader_image_build_status_index" on "grader_image_build" ("status");
alter table "grader_image_build" add constraint "grader_image_build_kind_check" check ("kind" in ('SETUP', 'GRADER'));
alter table "grader_image_build" add constraint "grader_image_build_status_check" check ("status" in ('QUEUED', 'BUILDING', 'READY', 'FAILED'));

create table "grading_type" ("id" serial primary key, "type" text not null);
alter table "grading_type" add constraint "grading_type_type_check" check ("type" in ('CHECKOFF', 'AUTOGRADE', 'NONE'));

create table "platform_job" ("key" text not null, "enabled" boolean not null default true, "every_minutes" int not null, "cron" text null, "timezone" text null, "next_run_at" timestamptz not null, "running_since" timestamptz null, "heartbeat_at" timestamptz null, "updated_at" timestamptz not null, primary key ("key"));

create table "platform_settings" ("id" int not null, "max_grader_timeout_seconds" int not null, "max_grader_memory_mb" int not null, "max_upload_mb" int not null default 500, "request_log_mode" text not null default 'ERRORS', "log_retention_days" int not null default 30, "max_build_seconds" int not null default 900, "max_build_memory_mb" int not null default 2048, "max_image_mb" int not null default 4096, "sandbox_shell_enabled" boolean not null default true, "max_sandbox_sessions" int not null default 5, "agent_access_enabled" boolean not null default true, "updated_at" timestamptz not null, primary key ("id"));
alter table "platform_settings" add constraint "platform_settings_request_log_mode_check" check ("request_log_mode" in ('ERRORS', 'ALL'));

create table "storage_snapshot" ("kind" text not null, "data" jsonb null, "measured_at" timestamptz null, "requested_at" timestamptz null, "pending_removal" jsonb not null default '[]', primary key ("kind"));

create table "submission_type" ("id" serial primary key, "type" text not null);
alter table "submission_type" add constraint "submission_type_type_check" check ("type" in ('RichText', 'PlainText', 'FileUpload', 'File', 'None'));

create table "user" ("id" serial primary key, "email" varchar(255) not null, "first_name" varchar(100) not null, "last_name" varchar(100) not null, "hashed_password" varchar(255) not null, "roles" text[] not null, "created_at" timestamptz not null, "updated_at" timestamptz not null);
alter table "user" add constraint "user_email_unique" unique ("email");
alter table "user" add constraint "user_roles_allowed_check" check ("roles" in (array['STUDENT']::text[], array['TEACHER']::text[], array['PLATFORM_ADMIN']::text[], array['TEACHER', 'PLATFORM_ADMIN']::text[]));
alter table "user" add constraint "user_roles_check" check ("roles" <@ array['STUDENT'::text, 'TEACHER'::text, 'PLATFORM_ADMIN'::text]);

create table "request_log" ("id" serial primary key, "request_id" text not null, "created_at" timestamptz not null, "method" text not null, "path" text not null, "route" text null, "query" jsonb null, "status_code" int not null, "duration_ms" int not null, "user_id" int null, "user_email" text null, "user_roles" text[] null, "ip" text null, "user_agent" text null, "request_headers" jsonb null, "request_body" text null, "response_body" text null, "error_name" text null, "error_message" text null, "error_count" int not null default 0, "warn_count" int not null default 0);
alter table "request_log" add constraint "request_log_request_id_unique" unique ("request_id");
create index "request_log_user_id_index" on "request_log" ("user_id");
create index "request_log_status_code_index" on "request_log" ("status_code");
create index "request_log_created_at_index" on "request_log" ("created_at");
alter table "request_log" add constraint "request_log_user_roles_check" check ("user_roles" <@ array['STUDENT'::text, 'TEACHER'::text, 'PLATFORM_ADMIN'::text]);

create table "refresh_token" ("id" serial primary key, "user_id" int not null, "token_hash" varchar(64) not null, "expires_at" timestamptz not null, "is_revoked" boolean not null default false, "replaced_by_token_hash" varchar(64) null, "created_at" timestamptz not null);
create index "refresh_token_token_hash_index" on "refresh_token" ("token_hash");

create table "job_run" ("id" serial primary key, "job_key" text not null, "trigger" text not null, "triggered_by_id" int null, "triggered_by_email" text null, "status" text not null default 'RUNNING', "started_at" timestamptz not null, "finished_at" timestamptz null, "result" jsonb null, "error" text null, "process_id" text not null);
create index "job_run_job_key_started_at_index" on "job_run" ("job_key", "started_at");
alter table "job_run" add constraint "job_run_trigger_check" check ("trigger" in ('SCHEDULED', 'MANUAL'));
alter table "job_run" add constraint "job_run_status_check" check ("status" in ('RUNNING', 'SUCCEEDED', 'FAILED'));

create table "grader_config" ("id" serial primary key, "name" varchar(80) not null, "description" text null, "notes" text null, "is_system_default" boolean not null default false, "owner_id" int null, "image" text not null, "network_access" text not null, "timeout_seconds" int not null, "memory_mb" int not null, "input_file_path" text not null, "output_file_path" text not null, "report_file_path" text null, "student_dir" text not null, "grader_dir" text not null, "text_answer_file_name" text not null, "setup_command" text null, "command" text not null, "working_dir" text not null, "unwrap_single_folder" boolean not null, "record_activity" boolean not null default false, "record_file_opens" boolean not null default false, "allow_docker" boolean not null default false, "docker_images" text null, "created_at" timestamptz not null, "updated_at" timestamptz not null);
create unique index "grader_config_single_system_default" on "grader_config" ("is_system_default") where is_system_default;
create index "grader_config_owner_id_index" on "grader_config" ("owner_id");
alter table "grader_config" add constraint "grader_config_network_access_check" check ("network_access" in ('NONE', 'FULL'));

create table "lab" ("id" serial primary key, "owner_id" int not null, "name" varchar(80) not null, "settings" jsonb not null, "build_command" text null, "total_points" int not null default 100, "grader_file_name" text null, "grader_original_name" text null, "source_config_id" int null, "created_at" timestamptz not null, "updated_at" timestamptz not null);
create index "lab_owner_id_index" on "lab" ("owner_id");

create table "lab_sample" ("id" serial primary key, "lab_id" int not null, "name" varchar(80) not null, "kind" text not null, "text_content" text null, "file_name" text null, "original_name" text null, "expected_score" double precision null, "sort_order" int not null default 0, "created_at" timestamptz not null);
create index "lab_sample_lab_id_index" on "lab_sample" ("lab_id");
alter table "lab_sample" add constraint "lab_sample_kind_check" check ("kind" in ('ZIP', 'FILE', 'TEXT'));

create table "lab_run" ("id" serial primary key, "lab_id" int not null, "sample_id" int not null, "status" text not null default 'QUEUED', "queued_at" timestamptz not null, "started_at" timestamptz null, "finished_at" timestamptz null, "job_id" text null, "worker_id" text null, "config_snapshot" jsonb null, "grader_file_name" text null, "agent_name" text null, "image_tag" text null, "image_build_id" int null, "phase" text null, "exit_code" int null, "timed_out" boolean not null default false, "score" double precision null, "feedback_html" text null, "raw_output" text null, "error_reason" text null, "error_detail" text null, "stdout" text null, "stdout_truncated" boolean not null default false, "stderr" text null, "stderr_truncated" boolean not null default false, "report" text null, "report_truncated" boolean not null default false, "activity_status" text not null default 'NOT_REQUESTED', "activity_file_name" text null, "activity_bytes" int null, "activity_summary" jsonb null, "checkpoints" jsonb null);
create index "lab_run_status_index" on "lab_run" ("status");
create index "lab_run_sample_id_queued_at_index" on "lab_run" ("sample_id", "queued_at");
create index "lab_run_lab_id_queued_at_index" on "lab_run" ("lab_id", "queued_at");
alter table "lab_run" add constraint "lab_run_status_check" check ("status" in ('QUEUED', 'RUNNING', 'AWAITING_REVIEW', 'GRADED', 'ERROR'));
alter table "lab_run" add constraint "lab_run_phase_check" check ("phase" in ('SETUP', 'PREPARE', 'RUN', 'READ_OUTPUT'));
alter table "lab_run" add constraint "lab_run_activity_status_check" check ("activity_status" in ('NOT_REQUESTED', 'RECORDED', 'TRUNCATED', 'LOST', 'FAILED'));

create table "sandbox_session" ("id" serial primary key, "owner_id" int not null, "lab_id" int not null, "sample_id" int not null, "status" text not null default 'STARTING', "stage" text not null default 'WORKSPACE', "grader_file_name" text null, "agent_name" text null, "setup_image_tag" text null, "build_image_tag" text null, "last_run_id" int null, "container_id" text null, "config_snapshot" jsonb null, "started_at" timestamptz not null, "last_activity_at" timestamptz not null, "ended_at" timestamptz null, "end_reason" text null, "error" text null);
create index "sandbox_session_status_index" on "sandbox_session" ("status");
create index "sandbox_session_owner_id_status_index" on "sandbox_session" ("owner_id", "status");
alter table "sandbox_session" add constraint "sandbox_session_status_check" check ("status" in ('STARTING', 'READY', 'CHANGING', 'ENDED'));
alter table "sandbox_session" add constraint "sandbox_session_stage_check" check ("stage" in ('SETUP', 'BUILD', 'WORKSPACE', 'RUN'));
alter table "sandbox_session" add constraint "sandbox_session_end_reason_check" check ("end_reason" in ('USER', 'IDLE', 'MAX_AGE', 'CONTAINER_STOPPED', 'ERROR', 'SERVER_RESTART'));

create table "course" ("id" serial primary key, "title" varchar(50) not null, "sequence_number" int null, "semester" text null, "year" int null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "archived_at" timestamptz null, "teacher_id" int not null);
alter table "course" add constraint "course_semester_check" check ("semester" in ('Summer', 'Fall', 'Winter'));

create table "course_membership" ("id" serial primary key, "course_id" int not null, "user_id" int not null, "role" text not null default 'STUDENT', "created_at" timestamptz not null, "updated_at" timestamptz not null);
alter table "course_membership" add constraint "course_membership_course_id_user_id_unique" unique ("course_id", "user_id");
alter table "course_membership" add constraint "course_membership_role_check" check ("role" in ('STUDENT', 'TEACHING_ASSISTANT'));

create table "course_invite" ("id" serial primary key, "course_id" int not null, "email" varchar(255) not null, "role" text not null default 'STUDENT', "invited_by_id" int null, "created_at" timestamptz not null);
create index "course_invite_email_index" on "course_invite" ("email");
alter table "course_invite" add constraint "course_invite_course_id_email_unique" unique ("course_id", "email");
alter table "course_invite" add constraint "course_invite_role_check" check ("role" in ('STUDENT', 'TEACHING_ASSISTANT'));

create table "assignment" ("id" serial primary key, "title" varchar(50) not null, "due_date" timestamptz null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "visable_to_students" boolean not null default false, "instructions" text null, "instructions_format" text not null default 'RICH_TEXT', "step_progression_mode" text not null default 'FREE', "course_id" int not null);
alter table "assignment" add constraint "assignment_instructions_format_check" check ("instructions_format" in ('RICH_TEXT', 'HTML', 'PLAIN_TEXT'));
alter table "assignment" add constraint "assignment_step_progression_mode_check" check ("step_progression_mode" in ('FREE', 'SEQUENTIAL'));

create table "step" ("id" serial primary key, "title" varchar(255) null, "is_draft" boolean not null default false, "content_type" text not null default 'RICH_TEXT', "step_html" text null, "step_rich_text" text null, "grading_notes" text null, "grading_notes_format" text not null default 'RICH_TEXT', "points" int not null, "max_attempts" int null, "min_score" int null, "order" int not null, "grading_file_name" varchar(255) null, "grading_file_sha256" text null, "build_command" text null, "completion_criterion" text not null default 'MANUAL_CHECKOFF', "unlocked_attempts" int null, "max_upload_mb" int not null default 50, "created_at" timestamptz not null, "updated_at" timestamptz not null, "submission_type_id" int not null, "grading_type_id" int not null, "grader_config_id" int null, "assignment_id" int not null);
alter table "step" add constraint "step_content_type_check" check ("content_type" in ('HTML', 'RICH_TEXT'));
alter table "step" add constraint "step_grading_notes_format_check" check ("grading_notes_format" in ('RICH_TEXT', 'HTML', 'PLAIN_TEXT'));
alter table "step" add constraint "step_completion_criterion_check" check ("completion_criterion" in ('MANUAL_CHECKOFF', 'FULL_POINTS', 'ATTEMPT_THRESHOLD'));

create table "solution" ("id" serial primary key, "attempts" int not null default 0, "is_complete" boolean not null default false, "user_id" int not null, "step_id" int not null);
alter table "solution" add constraint "solution_user_id_step_id_unique" unique ("user_id", "step_id");

create table "submission" ("id" serial primary key, "content" text null, "grade" int null, "feedback_html" text not null, "status" text not null default 'AWAITING_REVIEW', "grading_error" text null, "grading_queued_at" timestamptz null, "grading_started_at" timestamptz null, "grading_finished_at" timestamptz null, "graded_by_id" int null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "solution_id" int not null);
alter table "submission" add constraint "submission_status_check" check ("status" in ('QUEUED', 'RUNNING', 'AWAITING_REVIEW', 'GRADED', 'ERROR'));

create table "grading_run" ("id" serial primary key, "submission_id" int not null, "run_number" int not null, "trigger" text not null, "requested_by_id" int null, "status" text not null default 'QUEUED', "job_id" text null, "request_id" text null, "queued_at" timestamptz not null, "started_at" timestamptz null, "finished_at" timestamptz null, "grader_file_name" text null, "image" text null, "image_tag" text null, "image_build_id" int null, "worker_id" text null, "exit_code" int null, "timed_out" boolean not null default false, "reported_score" double precision null, "final_score" double precision null, "feedback_html" text null, "raw_output" text null, "phase" text null, "error_reason" text null, "error_detail" text null, "stdout" text null, "stdout_truncated" boolean not null default false, "stderr" text null, "stderr_truncated" boolean not null default false, "config_snapshot" jsonb null, "report" text null, "report_truncated" boolean not null default false, "activity_status" text not null default 'NOT_REQUESTED', "activity_file_name" text null, "activity_bytes" int null, "activity_summary" jsonb null);
create index "grading_run_queued_at_index" on "grading_run" ("queued_at");
create index "grading_run_status_index" on "grading_run" ("status");
create index "grading_run_submission_id_run_number_index" on "grading_run" ("submission_id", "run_number");
alter table "grading_run" add constraint "grading_run_trigger_check" check ("trigger" in ('SUBMISSION', 'REGRADE', 'RETRY_AFTER_CRASH'));
alter table "grading_run" add constraint "grading_run_status_check" check ("status" in ('QUEUED', 'RUNNING', 'AWAITING_REVIEW', 'GRADED', 'ERROR'));
alter table "grading_run" add constraint "grading_run_phase_check" check ("phase" in ('SETUP', 'PREPARE', 'RUN', 'READ_OUTPUT'));
alter table "grading_run" add constraint "grading_run_activity_status_check" check ("activity_status" in ('NOT_REQUESTED', 'RECORDED', 'TRUNCATED', 'LOST', 'FAILED'));

create table "assignment_attachment" ("id" serial primary key, "assignment_id" int not null, "step_id" int null, "kind" text not null default 'FILE', "file_name" varchar(255) not null, "url" text null, "stored_name" varchar(255) null, "mime_type" varchar(127) null, "size_bytes" bigint null, "uploaded_by_id" int null, "created_at" timestamptz not null);
create index "assignment_attachment_assignment_id_index" on "assignment_attachment" ("assignment_id");
create index "assignment_attachment_step_id_index" on "assignment_attachment" ("step_id");
alter table "assignment_attachment" add constraint "assignment_attachment_kind_check" check ("kind" in ('FILE', 'LINK'));

create table "api_token" ("id" serial primary key, "owner_id" int not null, "name" text not null, "prefix" text not null, "token_hash" text not null, "created_at" timestamptz not null, "expires_at" timestamptz not null, "last_used_at" timestamptz null, "revoked_at" timestamptz null);
alter table "api_token" add constraint "api_token_token_hash_unique" unique ("token_hash");
create index "api_token_owner_id_index" on "api_token" ("owner_id");

create table "agent_tool_call" ("id" serial primary key, "owner_id" int not null, "token_id" int null, "token_name" text not null, "lab_id" int null, "tool" text not null, "args" jsonb null, "ok" boolean null, "result" text null, "duration_ms" int null, "created_at" timestamptz not null);
create index "agent_tool_call_created_at_index" on "agent_tool_call" ("created_at");
create index "agent_tool_call_lab_id_id_index" on "agent_tool_call" ("lab_id", "id");

alter table "request_log" add constraint "request_log_user_id_foreign" foreign key ("user_id") references "user" ("id") on delete set null;

alter table "refresh_token" add constraint "refresh_token_user_id_foreign" foreign key ("user_id") references "user" ("id") on delete cascade;

alter table "job_run" add constraint "job_run_triggered_by_id_foreign" foreign key ("triggered_by_id") references "user" ("id") on delete set null;

alter table "grader_config" add constraint "grader_config_owner_id_foreign" foreign key ("owner_id") references "user" ("id") on delete cascade;

alter table "lab" add constraint "lab_owner_id_foreign" foreign key ("owner_id") references "user" ("id") on delete cascade;
alter table "lab" add constraint "lab_source_config_id_foreign" foreign key ("source_config_id") references "grader_config" ("id") on delete set null;

alter table "lab_sample" add constraint "lab_sample_lab_id_foreign" foreign key ("lab_id") references "lab" ("id") on delete cascade;

alter table "lab_run" add constraint "lab_run_lab_id_foreign" foreign key ("lab_id") references "lab" ("id") on delete cascade;
alter table "lab_run" add constraint "lab_run_sample_id_foreign" foreign key ("sample_id") references "lab_sample" ("id") on delete cascade;
alter table "lab_run" add constraint "lab_run_image_build_id_foreign" foreign key ("image_build_id") references "grader_image_build" ("id") on delete set null;

alter table "sandbox_session" add constraint "sandbox_session_owner_id_foreign" foreign key ("owner_id") references "user" ("id") on delete cascade;
alter table "sandbox_session" add constraint "sandbox_session_lab_id_foreign" foreign key ("lab_id") references "lab" ("id") on delete cascade;
alter table "sandbox_session" add constraint "sandbox_session_sample_id_foreign" foreign key ("sample_id") references "lab_sample" ("id") on delete cascade;
alter table "sandbox_session" add constraint "sandbox_session_last_run_id_foreign" foreign key ("last_run_id") references "lab_run" ("id") on delete set null;

alter table "course" add constraint "course_teacher_id_foreign" foreign key ("teacher_id") references "user" ("id");

alter table "course_membership" add constraint "course_membership_course_id_foreign" foreign key ("course_id") references "course" ("id");
alter table "course_membership" add constraint "course_membership_user_id_foreign" foreign key ("user_id") references "user" ("id");

alter table "course_invite" add constraint "course_invite_course_id_foreign" foreign key ("course_id") references "course" ("id") on delete cascade;
alter table "course_invite" add constraint "course_invite_invited_by_id_foreign" foreign key ("invited_by_id") references "user" ("id") on delete set null;

alter table "assignment" add constraint "assignment_course_id_foreign" foreign key ("course_id") references "course" ("id");

alter table "step" add constraint "step_submission_type_id_foreign" foreign key ("submission_type_id") references "submission_type" ("id");
alter table "step" add constraint "step_grading_type_id_foreign" foreign key ("grading_type_id") references "grading_type" ("id");
alter table "step" add constraint "step_grader_config_id_foreign" foreign key ("grader_config_id") references "grader_config" ("id") on delete set null;
alter table "step" add constraint "step_assignment_id_foreign" foreign key ("assignment_id") references "assignment" ("id");

alter table "solution" add constraint "solution_user_id_foreign" foreign key ("user_id") references "user" ("id");
alter table "solution" add constraint "solution_step_id_foreign" foreign key ("step_id") references "step" ("id");

alter table "submission" add constraint "submission_graded_by_id_foreign" foreign key ("graded_by_id") references "user" ("id") on delete set null;
alter table "submission" add constraint "submission_solution_id_foreign" foreign key ("solution_id") references "solution" ("id");

alter table "grading_run" add constraint "grading_run_submission_id_foreign" foreign key ("submission_id") references "submission" ("id") on delete cascade;
alter table "grading_run" add constraint "grading_run_requested_by_id_foreign" foreign key ("requested_by_id") references "user" ("id") on delete set null;
alter table "grading_run" add constraint "grading_run_image_build_id_foreign" foreign key ("image_build_id") references "grader_image_build" ("id") on delete set null;

alter table "assignment_attachment" add constraint "assignment_attachment_assignment_id_foreign" foreign key ("assignment_id") references "assignment" ("id") on delete cascade;
alter table "assignment_attachment" add constraint "assignment_attachment_step_id_foreign" foreign key ("step_id") references "step" ("id") on delete cascade;
alter table "assignment_attachment" add constraint "assignment_attachment_uploaded_by_id_foreign" foreign key ("uploaded_by_id") references "user" ("id") on delete set null;

alter table "api_token" add constraint "api_token_owner_id_foreign" foreign key ("owner_id") references "user" ("id") on delete cascade;

alter table "agent_tool_call" add constraint "agent_tool_call_owner_id_foreign" foreign key ("owner_id") references "user" ("id") on delete cascade;
alter table "agent_tool_call" add constraint "agent_tool_call_token_id_foreign" foreign key ("token_id") references "api_token" ("id") on delete set null;
alter table "agent_tool_call" add constraint "agent_tool_call_lab_id_foreign" foreign key ("lab_id") references "lab" ("id") on delete cascade;
