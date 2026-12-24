import { Migration } from '@mikro-orm/migrations';

export class Migration20261224050017 extends Migration {

  override name = 'Migration20261224050017';

  override up(): void | Promise<void> {
    this.addSql(`create table "course_visit" ("id" serial primary key, "user_id" int not null, "course_id" int not null, "visited_at" timestamptz not null);`);
    this.addSql(`alter table "course_visit" add constraint "course_visit_user_id_course_id_unique" unique ("user_id", "course_id");`);

    this.addSql(`alter table "lab" add "last_opened_at" timestamptz null;`);

    this.addSql(`alter table "course_visit" add constraint "course_visit_user_id_foreign" foreign key ("user_id") references "user" ("id") on delete cascade;`);
    this.addSql(`alter table "course_visit" add constraint "course_visit_course_id_foreign" foreign key ("course_id") references "course" ("id") on delete cascade;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "course_visit" cascade;`);

    this.addSql(`alter table "lab" drop column "last_opened_at";`);
  }

}
