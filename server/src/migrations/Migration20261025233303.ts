import { Migration } from '@mikro-orm/migrations';

export class Migration20261025233303 extends Migration {

  override name = 'Migration20261025233303';

  override up(): void | Promise<void> {
    this.addSql(`create table "course_invite" ("id" serial primary key, "course_id" int not null, "email" varchar(255) not null, "role" text not null default 'STUDENT', "invited_by_id" int null, "created_at" timestamptz not null);`);
    this.addSql(`create index "course_invite_email_index" on "course_invite" ("email");`);
    this.addSql(`alter table "course_invite" add constraint "course_invite_course_id_email_unique" unique ("course_id", "email");`);

    this.addSql(`alter table "course_invite" add constraint "course_invite_course_id_foreign" foreign key ("course_id") references "course" ("id") on delete cascade;`);
    this.addSql(`alter table "course_invite" add constraint "course_invite_invited_by_id_foreign" foreign key ("invited_by_id") references "user" ("id") on delete set null;`);
    this.addSql(`alter table "course_invite" add constraint "course_invite_role_check" check ("role" in ('STUDENT', 'TEACHING_ASSISTANT'));`);

    // Emails are now stored lowercased, so invites match however the address was typed
    this.addSql(`do $$ begin
      if exists (select 1 from "user" group by lower(trim("email")) having count(*) > 1) then
        raise exception 'Some accounts share an email apart from capitals or spaces. Change one of each pair before running this migration.';
      end if;
    end $$;`);
    this.addSql(`update "user" set "email" = lower(trim("email")) where "email" <> lower(trim("email"));`);
  }

  override down(): void | Promise<void> {
    // Lowercased emails stay as they are: the original capitals are gone
    this.addSql(`drop table if exists "course_invite" cascade;`);
  }

}
