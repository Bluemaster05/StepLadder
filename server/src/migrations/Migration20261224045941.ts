import { Migration } from '@mikro-orm/migrations';

export class Migration20261224045941 extends Migration {

  override name = 'Migration20261224045941';

  override up(): void | Promise<void> {
    this.addSql(`create table "user_feedback" ("id" serial primary key, "type" text not null, "message" text not null, "user_id" int null, "created_at" timestamptz not null);`);

    this.addSql(`alter table "user_feedback" add constraint "user_feedback_user_id_foreign" foreign key ("user_id") references "user" ("id") on delete set null;`);
    this.addSql(`alter table "user_feedback" add constraint "user_feedback_type_check" check ("type" in ('BUG_REPORT', 'FEATURE_REQUEST', 'SUGGESTION', 'OTHER'));`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "user_feedback" cascade;`);
  }

}
