import { Migration } from '@mikro-orm/migrations';

export class Migration20261203211400 extends Migration {
  override name = 'Migration20261203211400';

  override up(): void | Promise<void> {
    this.addSql(
      `alter table "grader_config" add "allow_docker" boolean not null default false, add "docker_images" text null;`,
    );
  }

  override down(): void | Promise<void> {
    this.addSql(
      `alter table "grader_config" drop column "allow_docker", drop column "docker_images";`,
    );
  }
}
