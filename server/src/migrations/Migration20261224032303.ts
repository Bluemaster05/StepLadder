import { Migration } from '@mikro-orm/migrations';

export class Migration20261224032303 extends Migration {

  override name = 'Migration20261224032303';

  override up(): void | Promise<void> {
    this.addSql(`create table "endpoint_limit" ("id" serial primary key, "method" text not null, "route" text not null, "slow_request_ms" int null, "flag_over_ms" int null);`);
    this.addSql(`alter table "endpoint_limit" add constraint "endpoint_limit_method_route_unique" unique ("method", "route");`);

    this.addSql(`alter table "request_timing" add "flagged" boolean not null default false;`);

    this.addSql(`alter table "request_log" add "flagged_over_ms" int null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "endpoint_limit" cascade;`);

    this.addSql(`alter table "request_log" drop column "flagged_over_ms";`);

    this.addSql(`alter table "request_timing" drop column "flagged";`);

  }

}
