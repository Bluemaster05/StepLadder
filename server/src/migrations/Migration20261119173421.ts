import { Migration } from '@mikro-orm/migrations';

export class Migration20261119173421 extends Migration {

  override name = 'Migration20261119173421';

  override up(): void | Promise<void> {
    this.addSql(`alter table "sandbox_session" drop constraint "sandbox_session_status_check";`);
    this.addSql(`alter table "sandbox_session" add "stage" text not null default 'WORKSPACE', add "grader_file_name" text null, add "setup_image_tag" text null, add "build_image_tag" text null, add "last_run_id" int null;`);
    this.addSql(`alter table "sandbox_session" add constraint "sandbox_session_last_run_id_foreign" foreign key ("last_run_id") references "lab_run" ("id") on delete set null;`);
    this.addSql(`alter table "sandbox_session" add constraint "sandbox_session_stage_check" check ("stage" in ('SETUP', 'BUILD', 'WORKSPACE', 'RUN'));`);
    this.addSql(`alter table "sandbox_session" add constraint "sandbox_session_status_check" check ("status" in ('STARTING', 'READY', 'CHANGING', 'ENDED'));`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "sandbox_session" drop constraint "sandbox_session_last_run_id_foreign";`);

    this.addSql(`alter table "sandbox_session" drop constraint "sandbox_session_stage_check";`);
    this.addSql(`alter table "sandbox_session" drop constraint "sandbox_session_status_check";`);
    this.addSql(`alter table "sandbox_session" drop column "stage", drop column "grader_file_name", drop column "setup_image_tag", drop column "build_image_tag", drop column "last_run_id";`);
    this.addSql(`alter table "sandbox_session" add constraint "sandbox_session_status_check" check ("status" in ('STARTING', 'READY', 'ENDED'));`);
  }

}
