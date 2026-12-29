import { Migration } from '@mikro-orm/migrations';

export class Migration20261229233219 extends Migration {

  override name = 'Migration20261229233219';

  override up(): void | Promise<void> {
    this.addSql(`create table "notification" ("id" serial primary key, "user_id" int not null, "type" text not null, "course_id" int null, "title" text not null, "body" text null, "due_at" timestamptz null, "link" text null, "read_at" timestamptz null, "created_at" timestamptz not null);`);
    this.addSql(`create index "notification_course_id_index" on "notification" ("course_id");`);
    this.addSql(`create index "notification_created_at_index" on "notification" ("created_at");`);
    this.addSql(`create index "notification_user_id_read_at_index" on "notification" ("user_id", "read_at");`);
    this.addSql(`create index "notification_user_id_id_index" on "notification" ("user_id", "id");`);

    this.addSql(`alter table "notification_sent" drop constraint "notification_sent_type_check";`);
    this.addSql(`alter table "notification_sent" add constraint "notification_sent_type_check" check ("type" in ('DUE_REMINDER', 'GRADE_POSTED', 'ASSIGNMENT_GRADED', 'NEW_ASSIGNMENT', 'DUE_DATE_CHANGED', 'COURSE_ADDED', 'GRADING_DIGEST', 'GRADING_FAILED', 'JOB_FAILED', 'USER_FEEDBACK', 'ACCOUNT_SECURITY'));`);

    this.addSql(`alter table "notification_preference" drop constraint "notification_preference_type_check";`);
    // The choices made so far were about the emails
    this.addSql(`alter table "notification_preference" rename column "enabled" to "email_enabled";`);
    this.addSql(`alter table "notification_preference" alter column "email_enabled" drop not null;`);
    this.addSql(`alter table "notification_preference" add "in_app_enabled" boolean null;`);
    this.addSql(`alter table "notification_preference" add constraint "notification_preference_type_check" check ("type" in ('DUE_REMINDER', 'GRADE_POSTED', 'ASSIGNMENT_GRADED', 'NEW_ASSIGNMENT', 'DUE_DATE_CHANGED', 'COURSE_ADDED', 'GRADING_DIGEST', 'GRADING_FAILED', 'JOB_FAILED', 'USER_FEEDBACK', 'ACCOUNT_SECURITY'));`);

    // What already went out by email isn't news in the app either
    this.addSql(`insert into "notification_sent" ("user_id", "type", "key", "sent_at") select "user_id", "type", 'in-app:' || "key", "sent_at" from "notification_sent";`);

    this.addSql(`alter table "assignment" add "announced_at" timestamptz null;`);
    // Students have already seen the assignments that are open
    this.addSql(`update "assignment" set "announced_at" = now() where "visable_to_students" and ("open_date" is null or "open_date" <= now());`);

    this.addSql(`alter table "notification" add constraint "notification_user_id_foreign" foreign key ("user_id") references "user" ("id") on delete cascade;`);
    this.addSql(`alter table "notification" add constraint "notification_course_id_foreign" foreign key ("course_id") references "course" ("id") on delete cascade;`);
    this.addSql(`alter table "notification" add constraint "notification_type_check" check ("type" in ('DUE_REMINDER', 'GRADE_POSTED', 'ASSIGNMENT_GRADED', 'NEW_ASSIGNMENT', 'DUE_DATE_CHANGED', 'COURSE_ADDED', 'GRADING_DIGEST', 'GRADING_FAILED', 'JOB_FAILED', 'USER_FEEDBACK', 'ACCOUNT_SECURITY'));`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "notification" cascade;`);

    this.addSql(`alter table "assignment" drop column "announced_at";`);

    this.addSql(`delete from "notification_sent" where "key" like 'in-app:%';`);
    // Rows of the new types would break the old checks
    this.addSql(`delete from "notification_preference" where "type" not in ('DUE_REMINDER', 'GRADE_POSTED', 'ASSIGNMENT_GRADED', 'GRADING_DIGEST', 'JOB_FAILED');`);
    // Never chosen for email, so there is nothing to keep
    this.addSql(`delete from "notification_preference" where "email_enabled" is null;`);

    this.addSql(`alter table "notification_preference" drop constraint "notification_preference_type_check";`);
    this.addSql(`alter table "notification_preference" drop column "in_app_enabled";`);
    this.addSql(`alter table "notification_preference" alter column "email_enabled" set not null;`);
    this.addSql(`alter table "notification_preference" rename column "email_enabled" to "enabled";`);
    this.addSql(`alter table "notification_preference" add constraint "notification_preference_type_check" check ("type" in ('DUE_REMINDER', 'GRADE_POSTED', 'ASSIGNMENT_GRADED', 'GRADING_DIGEST', 'JOB_FAILED'));`);

    this.addSql(`alter table "notification_sent" drop constraint "notification_sent_type_check";`);
    this.addSql(`alter table "notification_sent" add constraint "notification_sent_type_check" check ("type" in ('DUE_REMINDER', 'GRADE_POSTED', 'ASSIGNMENT_GRADED', 'GRADING_DIGEST', 'JOB_FAILED'));`);
  }

}
