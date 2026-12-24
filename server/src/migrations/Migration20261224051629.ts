import { Migration } from '@mikro-orm/migrations';

export class Migration20261224051629 extends Migration {

  override name = 'Migration20261224051629';

  override up(): void | Promise<void> {
    this.addSql(`create index "user_feedback_type_index" on "user_feedback" ("type");`);
    this.addSql(`create index "user_feedback_user_id_index" on "user_feedback" ("user_id");`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop index "user_feedback_type_index";`);
    this.addSql(`drop index "user_feedback_user_id_index";`);
  }

}
