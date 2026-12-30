import { Migration } from '@mikro-orm/migrations';

export class Migration20261230012218 extends Migration {

  override name = 'Migration20261230012218';

  override up(): void | Promise<void> {
    this.addSql(`create table "sign_up_domain" ("id" serial primary key, "domain" varchar(255) not null, "created_at" timestamptz not null);`);
    this.addSql(`alter table "sign_up_domain" add constraint "sign_up_domain_domain_unique" unique ("domain");`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "sign_up_domain" cascade;`);
  }

}
