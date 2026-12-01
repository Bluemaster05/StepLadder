import { Migration } from '@mikro-orm/migrations';

export class Migration20261126144215 extends Migration {

  override name = 'Migration20261126144215';

  override up(): void | Promise<void> {
    this.addSql(`create table "api_token" ("id" serial primary key, "owner_id" int not null, "name" text not null, "prefix" text not null, "token_hash" text not null, "created_at" timestamptz not null, "expires_at" timestamptz not null, "last_used_at" timestamptz null, "revoked_at" timestamptz null);`);
    this.addSql(`alter table "api_token" add constraint "api_token_token_hash_unique" unique ("token_hash");`);
    this.addSql(`create index "api_token_owner_id_index" on "api_token" ("owner_id");`);

    this.addSql(`alter table "platform_settings" add "agent_access_enabled" boolean not null default true;`);

    this.addSql(`alter table "lab_run" add "agent_name" text null;`);

    this.addSql(`alter table "sandbox_session" add "agent_name" text null;`);

    this.addSql(`alter table "api_token" add constraint "api_token_owner_id_foreign" foreign key ("owner_id") references "user" ("id") on delete cascade;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "api_token" cascade;`);

    this.addSql(`alter table "lab_run" drop column "agent_name";`);

    this.addSql(`alter table "platform_settings" drop column "agent_access_enabled";`);

    this.addSql(`alter table "sandbox_session" drop column "agent_name";`);
  }

}
