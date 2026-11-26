import { Migration } from '@mikro-orm/migrations';

export class Migration20261117204000 extends Migration {
  override name = 'Migration20261117204000';

  override up(): void | Promise<void> {
    this.addSql(`alter table "lab_run" add "checkpoints" jsonb null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "lab_run" drop column "checkpoints";`);
  }
}
