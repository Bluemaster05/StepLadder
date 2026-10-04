import { Migration } from '@mikro-orm/migrations';

export class Migration20261004192352 extends Migration {

  override name = 'Migration20261004192352';

  override up(): void | Promise<void> {
    this.addSql(`alter table "submission" add "graded_by_id" int null;`);
    this.addSql(`alter table "submission" add constraint "submission_graded_by_id_foreign" foreign key ("graded_by_id") references "user" ("id") on delete set null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "submission" drop constraint "submission_graded_by_id_foreign";`);

    this.addSql(`alter table "submission" drop column "graded_by_id";`);
  }

}
