import { Migration } from '@mikro-orm/migrations';

export class Migration20261223171645 extends Migration {

  override name = 'Migration20261223171645';

  override up(): void | Promise<void> {
    this.addSql(`create table "request_timing" ("id" serial primary key, "created_at" timestamptz not null, "method" text not null, "route" text null, "status_code" int not null, "duration_ms" int not null, "db_ms" int not null, "query_count" int not null);`);
    this.addSql(`create index "request_timing_created_at_index" on "request_timing" ("created_at");`);

    this.addSql(`create table "server_sample" ("id" serial primary key, "created_at" timestamptz not null, "process_id" text not null, "cpu_percent" double precision not null, "memory_percent" double precision not null, "event_loop_delay_ms" double precision not null, "db_ping_ms" double precision not null, "grading_running" int not null, "grading_queued" int not null);`);
    this.addSql(`create index "server_sample_created_at_index" on "server_sample" ("created_at");`);

    this.addSql(`alter table "platform_settings" add "slow_request_ms" int not null default 1000;`);

    this.addSql(`alter table "request_log" add "db_ms" int null, add "query_count" int null, add "slowest_queries" jsonb null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "request_timing" cascade;`);
    this.addSql(`drop table if exists "server_sample" cascade;`);

    this.addSql(`alter table "platform_settings" drop column "slow_request_ms";`);

    this.addSql(`alter table "request_log" drop column "db_ms", drop column "query_count", drop column "slowest_queries";`);
  }

}
