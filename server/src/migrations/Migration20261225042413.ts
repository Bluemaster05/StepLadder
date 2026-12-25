import { Migration } from '@mikro-orm/migrations';

export class Migration20261225042413 extends Migration {

  override name = 'Migration20261225042413';

  override up(): void | Promise<void> {
    this.addSql(`create table "assignment_due_date_override" ("id" serial primary key, "assignment_id" int not null, "user_id" int not null, "due_date" timestamptz not null, "overridden_by_id" int null, "overridden_at" timestamptz not null);`);
    this.addSql(`create index "assignment_due_date_override_user_id_index" on "assignment_due_date_override" ("user_id");`);
    this.addSql(`create index "assignment_due_date_override_overridden_by_id_index" on "assignment_due_date_override" ("overridden_by_id");`);
    this.addSql(`alter table "assignment_due_date_override" add constraint "assignment_due_date_override_assignment_id_user_id_unique" unique ("assignment_id", "user_id");`);

    this.addSql(`alter table "solution" add "extra_attempts" int null, add "extra_attempts_by_id" int null, add "extra_attempts_at" timestamptz null;`);
    this.addSql(`alter table "solution" add constraint "solution_extra_attempts_by_id_foreign" foreign key ("extra_attempts_by_id") references "user" ("id") on delete set null;`);
    this.addSql(`create index "solution_extra_attempts_by_id_index" on "solution" ("extra_attempts_by_id");`);

    this.addSql(`alter table "assignment_due_date_override" add constraint "assignment_due_date_override_assignment_id_foreign" foreign key ("assignment_id") references "assignment" ("id") on delete cascade;`);
    this.addSql(`alter table "assignment_due_date_override" add constraint "assignment_due_date_override_user_id_foreign" foreign key ("user_id") references "user" ("id") on delete cascade;`);
    this.addSql(`alter table "assignment_due_date_override" add constraint "assignment_due_date_override_overridden_by_id_foreign" foreign key ("overridden_by_id") references "user" ("id") on delete set null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "assignment_due_date_override" cascade;`);

    this.addSql(`alter table "solution" drop constraint "solution_extra_attempts_by_id_foreign";`);

    this.addSql(`drop index "solution_extra_attempts_by_id_index";`);
    this.addSql(`alter table "solution" drop column "extra_attempts", drop column "extra_attempts_by_id", drop column "extra_attempts_at";`);
  }

}
