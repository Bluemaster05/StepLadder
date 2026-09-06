import { Migration } from '@mikro-orm/migrations';

export class Migration20260426165945 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table "assignment" add column "visable_to_students" boolean not null default false;`,
    );

    this.addSql(
      `alter table "step" add column "order" int not null default 0, add column "grading_file_name" varchar(255) null;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`alter table "assignment" drop column "visable_to_students";`);

    this.addSql(
      `alter table "step" drop column "order", drop column "grading_file_name";`,
    );
  }
}
