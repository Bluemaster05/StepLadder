import { Migration } from '@mikro-orm/migrations';

export class Migration20260922145004 extends Migration {

  override name = 'Migration20260922145004';

  override up(): void | Promise<void> {
    this.addSql(`create table "grading_type" ("id" serial primary key, "type" text not null);`);
    this.addSql(`alter table "grading_type" add constraint "grading_type_type_check" check ("type" in ('CHECKOFF', 'AUTOGRADE', 'NONE'));`);

    this.addSql(`create table "submission_type" ("id" serial primary key, "type" text not null);`);
    this.addSql(`alter table "submission_type" add constraint "submission_type_type_check" check ("type" in ('RichText', 'PlainText', 'FileUpload', 'None'));`);

    this.addSql(`create table "user" ("id" serial primary key, "email" varchar(255) not null, "hashed_password" varchar(255) not null, "role" text not null default 'STUDENT', "created_at" timestamptz not null, "updated_at" timestamptz not null);`);
    this.addSql(`alter table "user" add constraint "user_role_check" check ("role" in ('STUDENT', 'TEACHER', 'PLATFORM_ADMIN'));`);

    this.addSql(`create table "refresh_token" ("id" serial primary key, "user_id" int not null, "token_hash" varchar(64) not null, "expires_at" timestamptz not null, "is_revoked" boolean not null default false, "replaced_by_token_hash" varchar(64) null, "created_at" timestamptz not null);`);
    this.addSql(`create index "refresh_token_token_hash_index" on "refresh_token" ("token_hash");`);

    this.addSql(`create table "course" ("id" serial primary key, "title" varchar(50) not null, "sequence_number" int null, "semester" text null, "year" int null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "teacher_id" int not null);`);
    this.addSql(`alter table "course" add constraint "course_semester_check" check ("semester" in ('Summer', 'Fall', 'Winter'));`);

    this.addSql(`create table "course_membership" ("id" serial primary key, "course_id" int not null, "user_id" int not null, "role" text not null default 'STUDENT', "created_at" timestamptz not null, "updated_at" timestamptz not null);`);
    this.addSql(`alter table "course_membership" add constraint "course_membership_course_id_user_id_unique" unique ("course_id", "user_id");`);
    this.addSql(`alter table "course_membership" add constraint "course_membership_role_check" check ("role" in ('STUDENT', 'TEACHING_ASSISTANT'));`);

    this.addSql(`create table "assignment" ("id" serial primary key, "title" varchar(50) not null, "due_date" timestamptz null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "visable_to_students" boolean not null default false, "step_progression_mode" text not null default 'FREE', "course_id" int not null);`);
    this.addSql(`alter table "assignment" add constraint "assignment_step_progression_mode_check" check ("step_progression_mode" in ('FREE', 'SEQUENTIAL'));`);

    this.addSql(`create table "step" ("id" serial primary key, "content_type" text not null default 'RICH_TEXT', "step_html" text null, "points" int not null, "max_attempts" varchar(255) null, "order" int not null, "grading_file_name" varchar(255) null, "completion_criterion" text not null default 'MANUAL_CHECKOFF', "unlocked_attempts" int null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "submission_type_id" int not null, "grading_type_id" int not null, "assignment_id" int not null);`);
    this.addSql(`alter table "step" add constraint "step_content_type_check" check ("content_type" in ('HTML', 'RICH_TEXT'));`);
    this.addSql(`alter table "step" add constraint "step_completion_criterion_check" check ("completion_criterion" in ('MANUAL_CHECKOFF', 'FULL_POINTS', 'ATTEMPT_THRESHOLD'));`);

    this.addSql(`create table "solution" ("id" serial primary key, "attempts" int not null default 0, "is_complete" boolean not null default false, "user_id" int not null, "step_id" int not null);`);
    this.addSql(`alter table "solution" add constraint "solution_user_id_step_id_unique" unique ("user_id", "step_id");`);

    this.addSql(`create table "submission" ("id" serial primary key, "content" text null, "grade" int null, "feedback_html" text not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "solution_id" int not null);`);

    this.addSql(`alter table "refresh_token" add constraint "refresh_token_user_id_foreign" foreign key ("user_id") references "user" ("id") on delete cascade;`);

    this.addSql(`alter table "course" add constraint "course_teacher_id_foreign" foreign key ("teacher_id") references "user" ("id");`);

    this.addSql(`alter table "course_membership" add constraint "course_membership_course_id_foreign" foreign key ("course_id") references "course" ("id");`);
    this.addSql(`alter table "course_membership" add constraint "course_membership_user_id_foreign" foreign key ("user_id") references "user" ("id");`);

    this.addSql(`alter table "assignment" add constraint "assignment_course_id_foreign" foreign key ("course_id") references "course" ("id");`);

    this.addSql(`alter table "step" add constraint "step_submission_type_id_foreign" foreign key ("submission_type_id") references "submission_type" ("id");`);
    this.addSql(`alter table "step" add constraint "step_grading_type_id_foreign" foreign key ("grading_type_id") references "grading_type" ("id");`);
    this.addSql(`alter table "step" add constraint "step_assignment_id_foreign" foreign key ("assignment_id") references "assignment" ("id");`);

    this.addSql(`alter table "solution" add constraint "solution_user_id_foreign" foreign key ("user_id") references "user" ("id");`);
    this.addSql(`alter table "solution" add constraint "solution_step_id_foreign" foreign key ("step_id") references "step" ("id");`);

    this.addSql(`alter table "submission" add constraint "submission_solution_id_foreign" foreign key ("solution_id") references "solution" ("id");`);
  }

}
