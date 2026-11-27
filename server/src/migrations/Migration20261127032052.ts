import { Migration } from '@mikro-orm/migrations';

export class Migration20261127032052 extends Migration {

  override name = 'Migration20261127032052';

  override up(): void | Promise<void> {
    this.addSql(`create table "agent_tool_call" ("id" serial primary key, "owner_id" int not null, "token_id" int null, "token_name" text not null, "lab_id" int null, "tool" text not null, "args" jsonb null, "ok" boolean null, "result" text null, "duration_ms" int null, "created_at" timestamptz not null);`);
    this.addSql(`create index "agent_tool_call_created_at_index" on "agent_tool_call" ("created_at");`);
    this.addSql(`create index "agent_tool_call_lab_id_id_index" on "agent_tool_call" ("lab_id", "id");`);

    this.addSql(`alter table "agent_tool_call" add constraint "agent_tool_call_owner_id_foreign" foreign key ("owner_id") references "user" ("id") on delete cascade;`);
    this.addSql(`alter table "agent_tool_call" add constraint "agent_tool_call_token_id_foreign" foreign key ("token_id") references "api_token" ("id") on delete set null;`);
    this.addSql(`alter table "agent_tool_call" add constraint "agent_tool_call_lab_id_foreign" foreign key ("lab_id") references "lab" ("id") on delete cascade;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "agent_tool_call" cascade;`);
  }

}
