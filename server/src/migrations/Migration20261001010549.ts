import { Migration } from '@mikro-orm/migrations';

export class Migration20261001010549 extends Migration {
  override name = 'Migration20261001010549';

  override up(): void | Promise<void> {
    this.addSql(
      `alter table "user" add constraint "user_email_unique" unique ("email");`,
    );
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "user" drop constraint "user_email_unique";`);
  }
}
