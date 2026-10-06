import { Migration } from '@mikro-orm/migrations';

export class Migration20261001180512 extends Migration {

  override name = 'Migration20261001180512';

  override up(): void | Promise<void> {
    this.addSql(`alter table "grader_config" add "record_activity" boolean not null default false, add "record_file_opens" boolean not null default false;`);

    this.addSql(`alter table "grading_run" add "activity_status" text not null default 'NOT_REQUESTED', add "activity_file_name" text null, add "activity_bytes" int null, add "activity_summary" jsonb null;`);
    this.addSql(`alter table "grading_run" add constraint "grading_run_activity_status_check" check ("activity_status" in ('NOT_REQUESTED', 'RECORDED', 'TRUNCATED', 'LOST', 'FAILED'));`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "grader_config" drop column "record_activity", drop column "record_file_opens";`);

    this.addSql(`alter table "grading_run" drop constraint "grading_run_activity_status_check";`);
    this.addSql(`alter table "grading_run" drop column "activity_status", drop column "activity_file_name", drop column "activity_bytes", drop column "activity_summary";`);
  }

}
