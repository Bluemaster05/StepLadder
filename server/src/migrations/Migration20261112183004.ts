import { Migration } from '@mikro-orm/migrations';

export class Migration20261112183004 extends Migration {

  override name = 'Migration20261112183004';

  override up(): void | Promise<void> {
    this.addSql(`alter table "grader_image_build" add "retryable" boolean not null default false;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "grader_image_build" drop column "retryable";`);
  }

}
