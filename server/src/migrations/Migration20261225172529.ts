import { Migration } from '@mikro-orm/migrations';

export class Migration20261225172529 extends Migration {

  override name = 'Migration20261225172529';

  override up(): void | Promise<void> {
    this.addSql(`create table "submission_fingerprint" ("id" serial primary key, "solution_id" int not null, "submission_id" int not null, "engine_version" int not null, "kind" text not null, "content_sha256" text null, "token_count" int not null, "files" jsonb not null, "hashes" bytea not null, "is_sampled" boolean not null, "is_partial" boolean not null, "indexed_at" timestamptz not null);`);
    this.addSql(`alter table "submission_fingerprint" add constraint "submission_fingerprint_solution_id_unique" unique ("solution_id");`);
    this.addSql(`create index "submission_fingerprint_submission_id_index" on "submission_fingerprint" ("submission_id");`);

    this.addSql(`create table "similarity_step_state" ("id" serial primary key, "step_id" int not null, "scan_key" text not null, "scanned_at" timestamptz not null, "duration_ms" int not null, "student_count" int not null, "mostly_shared_count" int not null default 0, "partial_count" int not null default 0, "applied_threshold" int not null, "warning" text null, "boilerplate" bytea not null, "hash_limit" double precision not null);`);
    this.addSql(`alter table "similarity_step_state" add constraint "similarity_step_state_step_id_unique" unique ("step_id");`);

    this.addSql(`create table "similarity_flag" ("id" serial primary key, "step_id" int not null, "solution_a_id" int not null, "solution_b_id" int null, "submission_a_id" int not null, "submission_b_id" int null, "source" text not null, "status" text not null default 'OPEN', "match_type" text not null, "score" int null, "overlap" int null, "matched_tokens" int not null default 0, "group_id" int null, "note" text null, "flagged_by_id" int null, "reviewed_by_id" int null, "reviewed_at" timestamptz null, "created_at" timestamptz not null, "updated_at" timestamptz not null);`);
    this.addSql(`create index "similarity_flag_solution_a_id_index" on "similarity_flag" ("solution_a_id");`);
    this.addSql(`create index "similarity_flag_solution_b_id_index" on "similarity_flag" ("solution_b_id");`);
    this.addSql(`create index "similarity_flag_submission_a_id_index" on "similarity_flag" ("submission_a_id");`);
    this.addSql(`create index "similarity_flag_submission_b_id_index" on "similarity_flag" ("submission_b_id");`);
    this.addSql(`create index "similarity_flag_flagged_by_id_index" on "similarity_flag" ("flagged_by_id");`);
    this.addSql(`create index "similarity_flag_reviewed_by_id_index" on "similarity_flag" ("reviewed_by_id");`);
    this.addSql(`create index "similarity_flag_step_id_status_group_id_index" on "similarity_flag" ("step_id", "status", "group_id");`);
    this.addSql(`alter table "similarity_flag" add constraint "similarity_flag_step_id_solution_a_id_solution_b_id_unique" unique ("step_id", "solution_a_id", "solution_b_id");`);

    this.addSql(`alter table "assignment" add "allow_ta_similarity_resolution" boolean not null default false;`);

    this.addSql(`alter table "step" add "similarity_check_enabled" boolean not null default true, add "similarity_boilerplate_percent" int null, add "similarity_threshold_percent" int null;`);

    this.addSql(`alter table "submission_fingerprint" add constraint "submission_fingerprint_solution_id_foreign" foreign key ("solution_id") references "solution" ("id") on delete cascade;`);
    this.addSql(`alter table "submission_fingerprint" add constraint "submission_fingerprint_submission_id_foreign" foreign key ("submission_id") references "submission" ("id") on delete cascade;`);

    this.addSql(`alter table "similarity_step_state" add constraint "similarity_step_state_step_id_foreign" foreign key ("step_id") references "step" ("id") on delete cascade;`);
    this.addSql(`alter table "similarity_step_state" add constraint "similarity_step_state_warning_check" check ("warning" in ('THRESHOLD_RAISED', 'TOO_SIMILAR'));`);

    this.addSql(`alter table "similarity_flag" add constraint "similarity_flag_step_id_foreign" foreign key ("step_id") references "step" ("id") on delete cascade;`);
    this.addSql(`alter table "similarity_flag" add constraint "similarity_flag_solution_a_id_foreign" foreign key ("solution_a_id") references "solution" ("id") on delete cascade;`);
    this.addSql(`alter table "similarity_flag" add constraint "similarity_flag_solution_b_id_foreign" foreign key ("solution_b_id") references "solution" ("id") on delete cascade;`);
    this.addSql(`alter table "similarity_flag" add constraint "similarity_flag_submission_a_id_foreign" foreign key ("submission_a_id") references "submission" ("id") on delete cascade;`);
    this.addSql(`alter table "similarity_flag" add constraint "similarity_flag_submission_b_id_foreign" foreign key ("submission_b_id") references "submission" ("id") on delete cascade;`);
    this.addSql(`alter table "similarity_flag" add constraint "similarity_flag_flagged_by_id_foreign" foreign key ("flagged_by_id") references "user" ("id") on delete set null;`);
    this.addSql(`alter table "similarity_flag" add constraint "similarity_flag_reviewed_by_id_foreign" foreign key ("reviewed_by_id") references "user" ("id") on delete set null;`);
    this.addSql(`alter table "similarity_flag" add constraint "similarity_flag_source_check" check ("source" in ('AUTO', 'MANUAL'));`);
    this.addSql(`alter table "similarity_flag" add constraint "similarity_flag_status_check" check ("status" in ('OPEN', 'CONFIRMED', 'DISMISSED'));`);
    this.addSql(`alter table "similarity_flag" add constraint "similarity_flag_match_type_check" check ("match_type" in ('EXACT_MATCH', 'IDENTICAL_FILE', 'CODE_SIMILARITY', 'TEXT_SIMILARITY', 'MANUAL'));`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "submission_fingerprint" cascade;`);
    this.addSql(`drop table if exists "similarity_step_state" cascade;`);
    this.addSql(`drop table if exists "similarity_flag" cascade;`);

    this.addSql(`alter table "assignment" drop column "allow_ta_similarity_resolution";`);

    this.addSql(`alter table "step" drop column "similarity_check_enabled", drop column "similarity_boilerplate_percent", drop column "similarity_threshold_percent";`);
  }

}
