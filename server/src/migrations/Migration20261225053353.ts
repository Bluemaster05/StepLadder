import { Migration } from '@mikro-orm/migrations';

export class Migration20261225053353 extends Migration {

  override name = 'Migration20261225053353';

  override up(): void | Promise<void> {
    this.addSql(`create table "step_activity" ("id" serial primary key, "user_id" int not null, "step_id" int not null, "active_seconds" int not null default 0, "review_seconds" int not null default 0, "visits" int not null default 1, "first_opened_at" timestamptz not null, "last_active_at" timestamptz not null);`);
    this.addSql(`create index "step_activity_step_id_index" on "step_activity" ("step_id");`);
    this.addSql(`alter table "step_activity" add constraint "step_activity_user_id_step_id_unique" unique ("user_id", "step_id");`);

    this.addSql(`alter table "solution" add "completed_at" timestamptz null;`);

    this.addSql(`alter table "step_activity" add constraint "step_activity_user_id_foreign" foreign key ("user_id") references "user" ("id") on delete cascade;`);
    this.addSql(`alter table "step_activity" add constraint "step_activity_step_id_foreign" foreign key ("step_id") references "step" ("id") on delete cascade;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "step_activity" cascade;`);

    this.addSql(`alter table "solution" drop column "completed_at";`);
  }

}
