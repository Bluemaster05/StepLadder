import { Migration } from '@mikro-orm/migrations';

/**
 * Adds the "File" submission type: one file of any allowed type (image, PDF, document,
 * zip...), kept as uploaded. "FileUpload" stays the zip-of-code type the grader unpacks.
 */
export class Migration20261115220135 extends Migration {
  override name = 'Migration20261115220135';

  override up(): void | Promise<void> {
    this.addSql(
      `alter table "submission_type" drop constraint "submission_type_type_check";`,
    );
    this.addSql(
      `alter table "submission_type" add constraint "submission_type_type_check" check ("type" in ('RichText', 'PlainText', 'FileUpload', 'File', 'None'));`,
    );
    // Existing databases get the row now; fresh ones also get it from the base seeder
    this.addSql(
      `insert into "submission_type" ("type") select 'File' where not exists (select 1 from "submission_type" where "type" = 'File');`,
    );
  }

  override down(): void | Promise<void> {
    this.addSql(
      `update "step" set "submission_type_id" = (select "id" from "submission_type" where "type" = 'FileUpload' limit 1) where "submission_type_id" in (select "id" from "submission_type" where "type" = 'File');`,
    );
    this.addSql(`delete from "submission_type" where "type" = 'File';`);
    this.addSql(
      `alter table "submission_type" drop constraint "submission_type_type_check";`,
    );
    this.addSql(
      `alter table "submission_type" add constraint "submission_type_type_check" check ("type" in ('RichText', 'PlainText', 'FileUpload', 'None'));`,
    );
  }
}
