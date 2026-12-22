import { Migration } from '@mikro-orm/migrations';

export class Migration20261221200615 extends Migration {

  override name = 'Migration20261221200615';

  override up(): void | Promise<void> {
    this.addSql(`create table "notification_sent" ("id" serial primary key, "user_id" int not null, "type" text not null, "key" varchar(100) not null, "sent_at" timestamptz not null);`);
    this.addSql(`create index "notification_sent_sent_at_index" on "notification_sent" ("sent_at");`);
    this.addSql(`alter table "notification_sent" add constraint "notification_sent_user_id_type_key_unique" unique ("user_id", "type", "key");`);

    this.addSql(`create table "notification_preference" ("id" serial primary key, "user_id" int not null, "type" text not null, "enabled" boolean not null, "updated_at" timestamptz not null);`);
    this.addSql(`alter table "notification_preference" add constraint "notification_preference_user_id_type_unique" unique ("user_id", "type");`);

    this.addSql(`create table "email_token" ("id" serial primary key, "user_id" int not null, "purpose" text not null, "token_hash" varchar(64) not null, "new_email" varchar(255) null, "expires_at" timestamptz not null, "used_at" timestamptz null, "created_at" timestamptz not null);`);
    this.addSql(`alter table "email_token" add constraint "email_token_token_hash_unique" unique ("token_hash");`);
    this.addSql(`create index "email_token_user_id_purpose_index" on "email_token" ("user_id", "purpose");`);

    this.addSql(`alter table "user" add "email_verified_at" timestamptz null;`);
    // Accounts made before email verification existed are trusted as they are. Only new
    // sign-ups (and emails an admin changes) need to verify
    this.addSql(`update "user" set "email_verified_at" = "created_at";`);

    this.addSql(`alter table "notification_sent" add constraint "notification_sent_user_id_foreign" foreign key ("user_id") references "user" ("id") on delete cascade;`);
    this.addSql(`alter table "notification_sent" add constraint "notification_sent_type_check" check ("type" in ('DUE_REMINDER', 'GRADE_POSTED', 'GRADING_DIGEST', 'JOB_FAILED'));`);

    this.addSql(`alter table "notification_preference" add constraint "notification_preference_user_id_foreign" foreign key ("user_id") references "user" ("id") on delete cascade;`);
    this.addSql(`alter table "notification_preference" add constraint "notification_preference_type_check" check ("type" in ('DUE_REMINDER', 'GRADE_POSTED', 'GRADING_DIGEST', 'JOB_FAILED'));`);

    this.addSql(`alter table "email_token" add constraint "email_token_user_id_foreign" foreign key ("user_id") references "user" ("id") on delete cascade;`);
    this.addSql(`alter table "email_token" add constraint "email_token_purpose_check" check ("purpose" in ('VERIFY_EMAIL', 'RESET_PASSWORD', 'SET_PASSWORD', 'CHANGE_EMAIL'));`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "notification_sent" cascade;`);
    this.addSql(`drop table if exists "notification_preference" cascade;`);
    this.addSql(`drop table if exists "email_token" cascade;`);

    this.addSql(`alter table "user" drop column "email_verified_at";`);
  }

}
