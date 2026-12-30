import { Migration } from '@mikro-orm/migrations';

export class Migration20261230031345 extends Migration {

  override name = 'Migration20261230031345';

  override up(): void | Promise<void> {
    this.addSql(`create table "course_mute" ("id" serial primary key, "user_id" int not null, "course_id" int not null, "created_at" timestamptz not null);`);
    this.addSql(`alter table "course_mute" add constraint "course_mute_user_id_course_id_unique" unique ("user_id", "course_id");`);

    this.addSql(`alter table "course_mute" add constraint "course_mute_user_id_foreign" foreign key ("user_id") references "user" ("id") on delete cascade;`);
    this.addSql(`alter table "course_mute" add constraint "course_mute_course_id_foreign" foreign key ("course_id") references "course" ("id") on delete cascade;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "course_mute" cascade;`);
  }

}
