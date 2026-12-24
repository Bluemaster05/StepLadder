import { Migration } from '@mikro-orm/migrations';

export class Migration20261224043017 extends Migration {

  override name = 'Migration20261224043017';

  override up(): void | Promise<void> {
    this.addSql(`alter table "platform_settings" add "grading_concurrency" int not null default 1, add "sandbox_concurrency" int not null default 1, add "grader_cpu_limit" double precision not null default 1;`);
    this.addSql(`alter table "platform_settings" alter column "max_sandbox_sessions" set default 2;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "platform_settings" drop column "grading_concurrency", drop column "sandbox_concurrency", drop column "grader_cpu_limit";`);
    this.addSql(`alter table "platform_settings" alter column "max_sandbox_sessions" set default 5;`);
  }

}
