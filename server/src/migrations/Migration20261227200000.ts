import { Migration } from '@mikro-orm/migrations';

/**
 * An early migration adds the settings row, so new installs got its fixed defaults: one
 * grading slot, whatever the server's size. Without the row the app adds it on first use,
 * with limits that fit the server. Installs that already have accounts keep their settings.
 */
export class Migration20261227200000 extends Migration {

  override name = 'Migration20261227200000';

  override up(): void | Promise<void> {
    this.addSql(`delete from "platform_settings" where not exists (select 1 from "user");`);
  }

  // Either version of the app works with or without the row
  override down(): void | Promise<void> {}

}
