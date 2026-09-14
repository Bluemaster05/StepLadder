import { Migration } from '@mikro-orm/migrations';

export class Migration20260910160000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table "refresh_token" (
        "id" serial primary key,
        "user_id" int not null,
        "token_hash" varchar(64) not null,
        "expires_at" timestamptz not null,
        "is_revoked" boolean not null default false,
        "replaced_by_token_hash" varchar(64) null,
        "created_at" timestamptz not null default now(),
        constraint "refresh_token_user_id_foreign" foreign key ("user_id") references "user" ("id") on update cascade on delete cascade
      );`,
    );

    this.addSql(
      `create index "refresh_token_token_hash_index" on "refresh_token" ("token_hash");`,
    );
    this.addSql(
      `create index "refresh_token_user_id_index" on "refresh_token" ("user_id");`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "refresh_token" cascade;`);
  }
}
