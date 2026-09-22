import { Migration } from '@mikro-orm/migrations';

export class Migration20260922145205 extends Migration {

  override name = 'Migration20260922145205';

  override up(): void | Promise<void> {
    this.addSql(`alter table "submission" alter column "content" type text using ("content"::text);`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "submission" alter column "content" type varchar(255) using ("content"::varchar(255));`);
  }

}
