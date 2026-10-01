import { Migration } from '@mikro-orm/migrations';

export class Migration20260930203954 extends Migration {
  override name = 'Migration20260930203954';

  override up(): void | Promise<void> {
    this.addSql(
      `alter table "step" alter column "max_attempts" type int using ("max_attempts"::int);`,
    );
  }

  override down(): void | Promise<void> {
    this.addSql(
      `alter table "step" alter column "max_attempts" type varchar(255) using ("max_attempts"::varchar(255));`,
    );
  }
}
