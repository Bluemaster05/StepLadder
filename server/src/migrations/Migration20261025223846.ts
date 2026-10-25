import { Migration } from '@mikro-orm/migrations';

export class Migration20261025223846 extends Migration {

  override name = 'Migration20261025223846';

  override up(): void | Promise<void> {
    this.addSql(`alter table "user" add "first_name" varchar(100) not null default '', add "last_name" varchar(100) not null default '';`);
    // Existing accounts get the name the app showed before: the email's local part, capitalized
    this.addSql(`update "user" set "first_name" = left(upper(left(split_part("email", '@', 1), 1)) || substr(split_part("email", '@', 1), 2), 100);`);
    this.addSql(`alter table "user" alter column "first_name" drop default, alter column "last_name" drop default;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "user" drop column "first_name", drop column "last_name";`);
  }

}
