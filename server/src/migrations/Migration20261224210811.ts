import { Migration } from '@mikro-orm/migrations';

export class Migration20261224210811 extends Migration {

  override name = 'Migration20261224210811';

  override up(): void | Promise<void> {
    this.addSql(`create table "assignment_grade_override" ("id" serial primary key, "assignment_id" int not null, "user_id" int not null, "grade" int not null, "overridden_by_id" int null, "overridden_at" timestamptz not null);`);
    this.addSql(`create index "assignment_grade_override_user_id_index" on "assignment_grade_override" ("user_id");`);
    this.addSql(`create index "assignment_grade_override_overridden_by_id_index" on "assignment_grade_override" ("overridden_by_id");`);
    this.addSql(`alter table "assignment_grade_override" add constraint "assignment_grade_override_assignment_id_user_id_unique" unique ("assignment_id", "user_id");`);

    this.addSql(`alter table "step" add "grade_policy" text not null default 'HIGHEST';`);
    this.addSql(`alter table "step" add constraint "step_grade_policy_check" check ("grade_policy" in ('HIGHEST', 'LATEST'));`);

    this.addSql(`alter table "solution" add "grade_override" int null, add "grade_overridden_by_id" int null, add "grade_overridden_at" timestamptz null;`);
    this.addSql(`alter table "solution" add constraint "solution_grade_overridden_by_id_foreign" foreign key ("grade_overridden_by_id") references "user" ("id") on delete set null;`);
    this.addSql(`create index "solution_grade_overridden_by_id_index" on "solution" ("grade_overridden_by_id");`);

    this.addSql(`alter table "assignment_grade_override" add constraint "assignment_grade_override_assignment_id_foreign" foreign key ("assignment_id") references "assignment" ("id") on delete cascade;`);
    this.addSql(`alter table "assignment_grade_override" add constraint "assignment_grade_override_user_id_foreign" foreign key ("user_id") references "user" ("id") on delete cascade;`);
    this.addSql(`alter table "assignment_grade_override" add constraint "assignment_grade_override_overridden_by_id_foreign" foreign key ("overridden_by_id") references "user" ("id") on delete set null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "assignment_grade_override" cascade;`);

    this.addSql(`alter table "solution" drop constraint "solution_grade_overridden_by_id_foreign";`);

    this.addSql(`drop index "solution_grade_overridden_by_id_index";`);
    this.addSql(`alter table "solution" drop column "grade_override", drop column "grade_overridden_by_id", drop column "grade_overridden_at";`);

    this.addSql(`alter table "step" drop constraint "step_grade_policy_check";`);
    this.addSql(`alter table "step" drop column "grade_policy";`);
  }

}
