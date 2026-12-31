import { Migration } from '@mikro-orm/migrations';

export class Migration20261231171726 extends Migration {

  override name = 'Migration20261231171726';

  override up(): void | Promise<void> {
    this.addSql(`alter table "lab" add "single_container" boolean not null default false;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "lab" drop column "single_container";`);
  }

}
